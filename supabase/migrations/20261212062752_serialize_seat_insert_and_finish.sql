-- First inserts and both finish RPCs take the same transaction lock before
-- reading scores. Updates to existing seats keep the original row guard.
--
-- A game's result (game_locked and included_in_stats turned on, placement,
-- is_winner) is written only by finish_game / finish_game_with_tiebreak and
-- cleared only by reopen_finished_game. All three run as the caller, so they
-- mark their writes with the transaction-local app.score_lifecycle flag
-- ('finish' or 'reopen'). Without that rule a player could lock or crown
-- their own open seat through the API: a fabricated win, and every later
-- first save in that game turned away as finished (VSFIN).
create or replace function public.session_scores_guard_writes()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  caller_id uuid;
begin
  if tg_op = 'INSERT' then
    -- BEFORE triggers run ahead of INSERT RLS. Let the existing policy reject
    -- unauthorized API callers without letting them lock another table's game.
    -- The default scorer trigger has already populated scored_by_user_id.
    if current_user in ('authenticated', 'anon') then
      caller_id := auth.uid();
      if caller_id is null
        or new.scored_by_user_id is distinct from caller_id
        or new.owner_user_id is distinct from caller_id
        or coalesce(new.game_locked, false)
        or coalesce(new.included_in_stats, false)
        or not (
          exists (
            select 1 from public.session_players sp
            where sp.session_id = new.session_id and sp.user_id = caller_id
          )
          or exists (
            select 1 from public.game_sessions gs
            where gs.id = new.session_id and gs.created_by = caller_id
          )
        )
      then
        return new;
      end if;

      if new.placement is not null or new.is_winner is not null then
        raise exception 'Only finishing the game can set its result.'
          using errcode = '42501';
      end if;
    end if;

    -- Privileged inserts (including add_player_to_session_verified) also
    -- enter here. Read lock state in a separate statement so READ COMMITTED
    -- sees the finish transaction if we had to wait for it.
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('valeria-score:seat-finalization:' || new.session_id::text, 0)
    );

    if exists (
      select 1
      from public.session_scores ss
      where ss.session_id = new.session_id
        and coalesce(ss.game_locked, false)
    ) then
      raise exception 'This game is finished. Ask the host to reopen it before changing scores.'
        using errcode = 'VSFIN';
    end if;

    return new;
  end if;

  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  if new.session_id is distinct from old.session_id then
    raise exception 'A score cannot be moved to another game.'
      using errcode = '42501';
  end if;

  if new.owner_user_id is not null
    and new.guest_profile_id is null
    and new.guest_entry_id is null
    and (
      new.owner_user_id is distinct from old.owner_user_id
      or old.guest_profile_id is not null
      or old.guest_entry_id is not null
    )
  then
    raise exception 'A score cannot be reassigned to another player.'
      using errcode = '42501';
  end if;

  if coalesce(old.game_locked, false)
    and coalesce(current_setting('app.score_lifecycle', true), '') <> 'reopen'
    and (
      not coalesce(new.game_locked, false)
      or new.duke_slug is distinct from old.duke_slug
      or new.inputs is distinct from old.inputs
      or new.score_total is distinct from old.score_total
      or new.draft_duke_slug is distinct from old.draft_duke_slug
      or new.draft_inputs is distinct from old.draft_inputs
      or new.draft_score_total is distinct from old.draft_score_total
      or new.placement is distinct from old.placement
      or new.is_winner is distinct from old.is_winner
      or new.included_in_stats is distinct from old.included_in_stats
      or new.confirmed_revision is distinct from old.confirmed_revision
      or new.recap_player_name is distinct from old.recap_player_name
      or new.recap_player_id is distinct from old.recap_player_id
    )
  then
    raise exception 'This game is finished. Ask the host to reopen it before changing scores.'
      using errcode = 'VSFIN';
  end if;

  -- Saves may still clear the flags (the app sends game_locked and
  -- included_in_stats false with every commit) and set confirmed_revision.
  if coalesce(current_setting('app.score_lifecycle', true), '') not in ('finish', 'reopen')
    and (
      (coalesce(new.game_locked, false) and not coalesce(old.game_locked, false))
      or (coalesce(new.included_in_stats, false) and not coalesce(old.included_in_stats, false))
      or new.placement is distinct from old.placement
      or new.is_winner is distinct from old.is_winner
    )
  then
    raise exception 'Only finishing the game can set its result.'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

-- Preserve the installed finish bodies and grants, including the newer
-- departed-seat handling on already hardened databases. The host check is
-- shared by both versions and precedes their first read of seat state.
-- After it, each takes the seat lock and marks its writes as the finish (see
-- the guard above). The flag is transaction-local: it ends with the RPC.
do $migration$
declare
  routine regprocedure;
  definition text;
  host_check constant text := $pattern$(raise exception 'Only the session creator can finish this game\.';[[:space:]]+end if;)$pattern$;
  lock_after_check constant text := $lock$\1

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('valeria-score:seat-finalization:' || p_session_id::text, 0)
  );

  perform pg_catalog.set_config('app.score_lifecycle', 'finish', true);$lock$;
begin
  foreach routine in array array[
    'public.finish_game(uuid)'::regprocedure,
    'public.finish_game_with_tiebreak(uuid,uuid[])'::regprocedure
  ] loop
    definition := pg_get_functiondef(routine);
    if regexp_count(definition, host_check) <> 1 then
      raise exception 'Could not locate the host authorization check in %', routine;
    end if;
    execute regexp_replace(definition, host_check, lock_after_check);
  end loop;
end;
$migration$;

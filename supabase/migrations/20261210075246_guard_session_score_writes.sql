-- Server-side guards for session_scores writes.
--
-- 1. INSERT policy. The old check was only `scored_by_user_id = auth.uid()`,
--    with no limit on which session or whose seat the row was for. A direct
--    insert is now allowed only when:
--      * the caller is the row's editor and its owner (self seats and guest
--        seats both carry owner_user_id = the person entering them; a guest
--        seat is told apart by guest_profile_id / guest_entry_id),
--      * the caller has a session_players row in the session or created it,
--      * the row starts unlocked and outside stats (finish_game sets both).
--    Rows for another registered player are created only by
--    add_player_to_session_verified, a SECURITY DEFINER function, and are
--    edited afterwards through the UPDATE policy.
--
-- 2. One row per seat. Unique partial indexes on (session_id, owner_user_id)
--    for player seats and (session_id, guest_entry_id) for guest seats. The
--    app retries a first save that hits the index as an update.
--
-- 3. BEFORE INSERT OR UPDATE trigger, for API callers only (current_user is
--    authenticated or anon; SECURITY DEFINER functions run as their owner and
--    the service role is trusted):
--      * no insert into a session that already has a locked row,
--      * a locked row cannot be unlocked, or have its score, draft or result
--        (placement, winner, stats flag, confirmed revision, recap name)
--        changed, except by reopen_finished_game, which sets a
--        transaction-local flag. finish_game only writes unlocked rows, so it
--        needs no flag,
--      * a row cannot move to another session, and cannot be turned into a
--        player seat for someone other than its current owner.
--    The finished-game errors use SQLSTATE VSFIN so the app can show its
--    "Game finished" alert rather than a generic save failure.

-- ---------- 1. INSERT policy ----------

do $$
declare
  existing_policy record;
begin
  if exists (
    select 1
    from pg_policies pol
    where pol.schemaname = 'public'
      and pol.tablename = 'session_scores'
      and pol.cmd = 'ALL'
      and pol.permissive = 'PERMISSIVE'
  ) then
    raise exception 'session_scores has a permissive FOR ALL policy, which would keep inserts open. Split it into per-command policies, then apply this migration again.';
  end if;

  for existing_policy in
    select pol.policyname
    from pg_policies pol
    where pol.schemaname = 'public'
      and pol.tablename = 'session_scores'
      and pol.cmd = 'INSERT'
  loop
    execute format('drop policy %I on public.session_scores', existing_policy.policyname);
  end loop;
end;
$$;

create policy session_scores_insert_own_seat
on public.session_scores
for insert
to authenticated
with check (
  scored_by_user_id = (select auth.uid())
  and owner_user_id = (select auth.uid())
  and not coalesce(game_locked, false)
  and not coalesce(included_in_stats, false)
  and (
    exists (
      select 1
      from public.session_players sp
      where sp.session_id = session_scores.session_id
        and sp.user_id = (select auth.uid())
    )
    or exists (
      select 1
      from public.game_sessions gs
      where gs.id = session_scores.session_id
        and gs.created_by = (select auth.uid())
    )
  )
);

-- ---------- 2. One row per seat ----------

do $$
begin
  if exists (
    select 1
    from public.session_scores ss
    where ss.owner_user_id is not null
      and ss.guest_profile_id is null
      and ss.guest_entry_id is null
    group by ss.session_id, ss.owner_user_id
    having count(*) > 1
  ) then
    raise exception 'session_scores has more than one player-seat row for the same player in one game. Remove the extra rows, then apply this migration again.';
  end if;

  if exists (
    select 1
    from public.session_scores ss
    where ss.guest_entry_id is not null
    group by ss.session_id, ss.guest_entry_id
    having count(*) > 1
  ) then
    raise exception 'session_scores has more than one row for the same guest entry in one game. Remove the extra rows, then apply this migration again.';
  end if;
end;
$$;

create unique index if not exists session_scores_one_player_seat_per_session
  on public.session_scores (session_id, owner_user_id)
  where owner_user_id is not null
    and guest_profile_id is null
    and guest_entry_id is null;

create unique index if not exists session_scores_one_row_per_guest_entry
  on public.session_scores (session_id, guest_entry_id)
  where guest_entry_id is not null;

-- ---------- 3. Write guard trigger ----------

create or replace function public.session_scores_guard_writes()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  if tg_op = 'INSERT' then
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

  return new;
end;
$$;

revoke all on function public.session_scores_guard_writes() from public, anon;
grant execute on function public.session_scores_guard_writes() to authenticated, service_role;

drop trigger if exists session_scores_guard_writes on public.session_scores;
create trigger session_scores_guard_writes
  before insert or update on public.session_scores
  for each row
  execute function public.session_scores_guard_writes();

-- reopen_finished_game is the one API path allowed to unlock rows. Same body
-- as 20260525240000, plus:
--   * the transaction-local flag the guard checks,
--   * seats with no owner (the player left the game or deleted their account)
--     keep their saved score current for the new revision. Nobody can save
--     those seats again, and finish_game still counts them, so without this a
--     reopened game could never be finished.
create or replace function public.reopen_finished_game(p_session_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  session_creator uuid;
  locked_row_count integer;
  new_score_revision integer;
begin
  if auth.uid() is null then
    raise exception 'User not authenticated';
  end if;

  select gs.created_by
  into session_creator
  from public.game_sessions gs
  where gs.id = p_session_id;

  if session_creator is null then
    raise exception 'Session not found';
  end if;

  if session_creator <> auth.uid() then
    raise exception 'Only the session creator can reopen this game.';
  end if;

  select count(*)
  into locked_row_count
  from public.session_scores ss
  where ss.session_id = p_session_id
    and coalesce(ss.game_locked, false);

  if locked_row_count = 0 then
    raise exception 'Only finished games can be reopened.';
  end if;

  update public.game_sessions
  set score_revision = coalesce(score_revision, 1) + 1
  where id = p_session_id
  returning score_revision into new_score_revision;

  perform set_config('app.score_lifecycle', 'reopen', true);

  update public.session_scores
  set
    game_locked = false,
    placement = null,
    is_winner = null,
    included_in_stats = false,
    updated_at = now()
  where session_id = p_session_id;

  update public.session_scores ss
  set confirmed_revision = new_score_revision
  where ss.session_id = p_session_id
    and ss.owner_user_id is null
    and ss.duke_slug is not null;

  perform set_config('app.score_lifecycle', '', true);
end;
$$;

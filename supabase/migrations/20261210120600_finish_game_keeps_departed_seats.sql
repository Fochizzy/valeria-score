-- finish_game and finish_game_with_tiebreak, after a reopen.
--
-- Same bodies as 20260811180659 with two changes:
--
-- 1. A game that already has locked rows is left alone. Finishing twice used
--    to re-rank a finished game by score and save time, which could undo the
--    order a host picked with the tiebreak.
--
-- 2. Seats with no owner keep what they finished with. When a player uses
--    "Delete My Involvement" or deletes their account, their seat in a
--    finished game stays as an anonymous row: no owner, recap name
--    'Mx. Doe', not counted in stats. reopen_finished_game (20261210120200)
--    now keeps those rows' saved score current, so they still count as ready
--    and the game can be finished again; here the finish keeps their recap
--    name and leaves them out of stats instead of renaming them
--    'Guest Player' and counting them again.
--
-- Seat counting is unchanged: an ownerless row still counts as a seat, and
-- because reopen keeps it ready it never blocks the finish. Leaving it out of
-- the count instead would let a game finish while a real player had not
-- saved, whenever the departed seat filled the count that player was missing.

create or replace function public.finish_game(p_session_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  session_creator uuid;
  expected_player_count integer;
  session_player_count integer;
  unjoined_seat_count integer;
  ready_score_count integer;
  required_score_count integer;
  session_score_revision integer;
  top_tie_count integer;
begin
  if auth.uid() is null then
    raise exception 'User not authenticated';
  end if;

  select
    gs.created_by,
    gs.expected_player_count,
    coalesce(gs.score_revision, 1)
  into
    session_creator,
    expected_player_count,
    session_score_revision
  from public.game_sessions gs
  where gs.id = p_session_id;

  if session_creator is null then
    raise exception 'Session not found';
  end if;

  if session_creator <> auth.uid() then
    raise exception 'Only the session creator can finish this game.';
  end if;

  -- A finished game stays as it is: a second finish (a double tap, or a
  -- second device) changes nothing. Reopen it first to change the result.
  if exists (
    select 1
    from public.session_scores ss
    where ss.session_id = p_session_id
      and coalesce(ss.game_locked, false)
  ) then
    return;
  end if;

  select
    count(*)::int as participant_count
  into session_player_count
  from public.session_players sp
  where sp.session_id = p_session_id;

  select
    count(*)::int as participant_count
  into unjoined_seat_count
  from public.session_scores ss
  where ss.session_id = p_session_id
    and (
      ss.guest_profile_id is not null
      or ss.guest_entry_id is not null
      or not exists (
        select 1
        from public.session_players sp
        where sp.session_id = ss.session_id
          and sp.user_id = ss.owner_user_id
      )
    );

  select count(*)
  into ready_score_count
  from public.session_scores ss
  where ss.session_id = p_session_id
    and ss.duke_slug is not null
    and coalesce(ss.confirmed_revision, 0) = session_score_revision;

  if ready_score_count = 0 then
    raise exception 'No scores found for this session';
  end if;

  expected_player_count := least(5, greatest(2, coalesce(expected_player_count, 2)));

  required_score_count := greatest(
    expected_player_count,
    coalesce(session_player_count, 0) + coalesce(unjoined_seat_count, 0),
    2
  );

  if ready_score_count < required_score_count then
    raise exception 'Every player must save a score before finishing the game.';
  end if;

  select count(*)
  into top_tie_count
  from public.session_scores ss
  where ss.session_id = p_session_id
    and ss.duke_slug is not null
    and coalesce(ss.confirmed_revision, 0) = session_score_revision
    and coalesce(ss.score_total, 0) = (
      select max(coalesce(inner_scores.score_total, 0))
      from public.session_scores inner_scores
      where inner_scores.session_id = p_session_id
        and inner_scores.duke_slug is not null
        and coalesce(inner_scores.confirmed_revision, 0) = session_score_revision
    );

  if top_tie_count > 1 then
    raise exception 'A top-score tie must be resolved before finishing the game.';
  end if;

  with ranked_scores as (
    select
      ss.id,
      row_number() over (
        order by coalesce(ss.score_total, 0) desc, ss.updated_at asc nulls last, ss.id asc
      ) as next_placement,
      case
        when ss.guest_profile_id is null
          and ss.guest_entry_id is null
          and ss.owner_user_id is not null
        then coalesce(
          nullif(btrim(p.display_name), ''),
          nullif(upper(btrim(p.public_player_id)), ''),
          nullif(btrim(ss.player_name), ''),
          'Player'
        )
        else coalesce(
          nullif(btrim(ss.player_name), ''),
          nullif(btrim(gp.display_name), ''),
          nullif(upper(btrim(gp.public_player_id)), ''),
          'Guest Player'
        )
      end as next_recap_player_name,
      case
        when ss.guest_profile_id is null
          and ss.guest_entry_id is null
          and ss.owner_user_id is not null
        then nullif(upper(btrim(p.public_player_id)), '')
        else nullif(upper(btrim(gp.public_player_id)), '')
      end as next_recap_player_id
    from public.session_scores ss
    left join public.profiles p
      on p.id = ss.owner_user_id
     and ss.guest_profile_id is null
     and ss.guest_entry_id is null
    left join public.guest_profiles gp
      on gp.id = ss.guest_profile_id
    where ss.session_id = p_session_id
      and ss.duke_slug is not null
      and coalesce(ss.confirmed_revision, 0) = session_score_revision
  )
  update public.session_scores ss
  set
    placement = ranked_scores.next_placement,
    is_winner = ranked_scores.next_placement = 1,
    game_locked = true,
    included_in_stats = not (
      ss.owner_user_id is null
      and ss.guest_profile_id is null
    ),
    recap_player_name = case
      when ss.owner_user_id is null and ss.recap_player_name is not null
      then ss.recap_player_name
      else ranked_scores.next_recap_player_name
    end,
    recap_player_id = case
      when ss.owner_user_id is null and ss.recap_player_name is not null
      then ss.recap_player_id
      else ranked_scores.next_recap_player_id
    end,
    updated_at = now()
  from ranked_scores
  where ss.id = ranked_scores.id;
end;
$$;

create or replace function public.finish_game_with_tiebreak(
  p_session_id uuid,
  p_tiebreak_score_ids uuid[]
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  session_creator uuid;
  expected_player_count integer;
  session_player_count integer;
  unjoined_seat_count integer;
  ready_score_count integer;
  required_score_count integer;
  session_score_revision integer;
  top_tied_score_ids uuid[];
  top_tied_count integer;
  submitted_count integer;
  distinct_submitted_count integer;
begin
  if auth.uid() is null then
    raise exception 'User not authenticated';
  end if;

  select
    gs.created_by,
    gs.expected_player_count,
    coalesce(gs.score_revision, 1)
  into
    session_creator,
    expected_player_count,
    session_score_revision
  from public.game_sessions gs
  where gs.id = p_session_id;

  if session_creator is null then
    raise exception 'Session not found';
  end if;

  if session_creator <> auth.uid() then
    raise exception 'Only the session creator can finish this game.';
  end if;

  -- A finished game stays as it is: a second finish (a double tap, or a
  -- second device) changes nothing. Reopen it first to change the result.
  if exists (
    select 1
    from public.session_scores ss
    where ss.session_id = p_session_id
      and coalesce(ss.game_locked, false)
  ) then
    return;
  end if;

  select
    count(*)::int as participant_count
  into session_player_count
  from public.session_players sp
  where sp.session_id = p_session_id;

  select
    count(*)::int as participant_count
  into unjoined_seat_count
  from public.session_scores ss
  where ss.session_id = p_session_id
    and (
      ss.guest_profile_id is not null
      or ss.guest_entry_id is not null
      or not exists (
        select 1
        from public.session_players sp
        where sp.session_id = ss.session_id
          and sp.user_id = ss.owner_user_id
      )
    );

  select count(*)
  into ready_score_count
  from public.session_scores ss
  where ss.session_id = p_session_id
    and ss.duke_slug is not null
    and coalesce(ss.confirmed_revision, 0) = session_score_revision;

  if ready_score_count = 0 then
    raise exception 'No scores found for this session';
  end if;

  expected_player_count := least(5, greatest(2, coalesce(expected_player_count, 2)));

  required_score_count := greatest(
    expected_player_count,
    coalesce(session_player_count, 0) + coalesce(unjoined_seat_count, 0),
    2
  );

  if ready_score_count < required_score_count then
    raise exception 'Every player must save a score before finishing the game.';
  end if;

  select
    coalesce(array_agg(ss.id order by ss.id), '{}'::uuid[]),
    count(*)::int
  into
    top_tied_score_ids,
    top_tied_count
  from public.session_scores ss
  where ss.session_id = p_session_id
    and ss.duke_slug is not null
    and coalesce(ss.confirmed_revision, 0) = session_score_revision
    and coalesce(ss.score_total, 0) = (
      select max(coalesce(inner_scores.score_total, 0))
      from public.session_scores inner_scores
      where inner_scores.session_id = p_session_id
        and inner_scores.duke_slug is not null
        and coalesce(inner_scores.confirmed_revision, 0) = session_score_revision
    );

  if top_tied_count < 2 then
    raise exception 'A tie-aware finish requires at least two current tied top scorers.';
  end if;

  submitted_count := coalesce(array_length(p_tiebreak_score_ids, 1), 0);

  if submitted_count <> top_tied_count then
    raise exception 'Submitted ids must match the current tied top scorers.';
  end if;

  select count(distinct submitted_id)
  into distinct_submitted_count
  from unnest(coalesce(p_tiebreak_score_ids, '{}'::uuid[])) as submitted_id;

  if distinct_submitted_count <> submitted_count then
    raise exception 'Submitted ids must be unique.';
  end if;

  if exists (
    select 1
    from unnest(coalesce(p_tiebreak_score_ids, '{}'::uuid[])) as submitted_id
    where not (submitted_id = any(top_tied_score_ids))
  ) then
    raise exception 'Submitted ids must match the current tied top scorers.';
  end if;

  if exists (
    select 1
    from unnest(top_tied_score_ids) as tied_id
    where not (tied_id = any(p_tiebreak_score_ids))
  ) then
    raise exception 'Submitted ids must match the current tied top scorers.';
  end if;

  with tied_ranked as (
    select
      ss.id,
      tied.ord::int as next_placement,
      case
        when ss.guest_profile_id is null
          and ss.guest_entry_id is null
          and ss.owner_user_id is not null
        then coalesce(
          nullif(btrim(p.display_name), ''),
          nullif(upper(btrim(p.public_player_id)), ''),
          nullif(btrim(ss.player_name), ''),
          'Player'
        )
        else coalesce(
          nullif(btrim(ss.player_name), ''),
          nullif(btrim(gp.display_name), ''),
          nullif(upper(btrim(gp.public_player_id)), ''),
          'Guest Player'
        )
      end as next_recap_player_name,
      case
        when ss.guest_profile_id is null
          and ss.guest_entry_id is null
          and ss.owner_user_id is not null
        then nullif(upper(btrim(p.public_player_id)), '')
        else nullif(upper(btrim(gp.public_player_id)), '')
      end as next_recap_player_id
    from unnest(p_tiebreak_score_ids) with ordinality as tied(score_id, ord)
    join public.session_scores ss
      on ss.id = tied.score_id
    left join public.profiles p
      on p.id = ss.owner_user_id
     and ss.guest_profile_id is null
     and ss.guest_entry_id is null
    left join public.guest_profiles gp
      on gp.id = ss.guest_profile_id
  ),
  remaining_ranked as (
    select
      ss.id,
      row_number() over (
        order by coalesce(ss.score_total, 0) desc, ss.updated_at asc nulls last, ss.id asc
      )::int + submitted_count as next_placement,
      case
        when ss.guest_profile_id is null
          and ss.guest_entry_id is null
          and ss.owner_user_id is not null
        then coalesce(
          nullif(btrim(p.display_name), ''),
          nullif(upper(btrim(p.public_player_id)), ''),
          nullif(btrim(ss.player_name), ''),
          'Player'
        )
        else coalesce(
          nullif(btrim(ss.player_name), ''),
          nullif(btrim(gp.display_name), ''),
          nullif(upper(btrim(gp.public_player_id)), ''),
          'Guest Player'
        )
      end as next_recap_player_name,
      case
        when ss.guest_profile_id is null
          and ss.guest_entry_id is null
          and ss.owner_user_id is not null
        then nullif(upper(btrim(p.public_player_id)), '')
        else nullif(upper(btrim(gp.public_player_id)), '')
      end as next_recap_player_id
    from public.session_scores ss
    left join public.profiles p
      on p.id = ss.owner_user_id
     and ss.guest_profile_id is null
     and ss.guest_entry_id is null
    left join public.guest_profiles gp
      on gp.id = ss.guest_profile_id
    where ss.session_id = p_session_id
      and ss.duke_slug is not null
      and coalesce(ss.confirmed_revision, 0) = session_score_revision
      and not (ss.id = any(p_tiebreak_score_ids))
  ),
  ranked_scores as (
    select * from tied_ranked
    union all
    select * from remaining_ranked
  )
  update public.session_scores ss
  set
    placement = ranked_scores.next_placement,
    is_winner = ranked_scores.next_placement = 1,
    game_locked = true,
    included_in_stats = not (
      ss.owner_user_id is null
      and ss.guest_profile_id is null
    ),
    recap_player_name = case
      when ss.owner_user_id is null and ss.recap_player_name is not null
      then ss.recap_player_name
      else ranked_scores.next_recap_player_name
    end,
    recap_player_id = case
      when ss.owner_user_id is null and ss.recap_player_name is not null
      then ss.recap_player_id
      else ranked_scores.next_recap_player_id
    end,
    updated_at = now()
  from ranked_scores
  where ss.id = ranked_scores.id;
end;
$$;

-- Games reopened before this change can hold ownerless rows whose saved
-- score is one revision behind, which blocks their finish. Bring those rows
-- up to the game's current revision. Only unlocked rows with no owner and a
-- saved duke are touched.
update public.session_scores ss
set confirmed_revision = coalesce(gs.score_revision, 1)
from public.game_sessions gs
where gs.id = ss.session_id
  and ss.owner_user_id is null
  and ss.duke_slug is not null
  and not coalesce(ss.game_locked, false)
  and coalesce(ss.confirmed_revision, 0) <> coalesce(gs.score_revision, 1);

-- Guest seats detached from a deleted guest stay out of stats.
--
-- When an account is deleted, the guests it created go, and their seats in
-- finished games stay with no guest (20261210075548). A seat that carried a
-- guest entry id kept its owner, the player who entered it, and was kept out
-- of stats only by included_in_stats = false. Reopening the game clears that
-- flag on every row, and the next finish counted the seat again, this time
-- as its owner's own game: a second history row and an extra game (and
-- possibly a win) in that player's stats. The deployed delete-account edge
-- function leaves the same shape until it calls delete_account_data.
--
--   * delete_account_data: detached seats lose their owner and editor too.
--     They keep player_name and recap_player_name.
--   * finish_game, finish_game_with_tiebreak: a seat with a guest entry id
--     but no guest profile is never counted. Such a seat is not its owner's
--     own seat, and there is no guest to credit. Otherwise the rule is
--     unchanged: guest seats count for the guest, own and added-player seats
--     for their owner, seats with no owner and no guest not at all.
--   * reopen_finished_game: those seats are brought up to the new score
--     revision with the ownerless ones, so nobody has to save them again
--     before the game can finish.
--   * Finished seats already in that shape lose their owner and editor and
--     drop out of stats. Unlocked ones (in a game reopened since) are left
--     to the finish rule above.
--
-- Bodies are otherwise those of 20261210075548 (delete_account_data),
-- 20261210075246 (reopen_finished_game) and 20261210075503 (the two finish
-- functions).

create or replace function public.delete_account_data(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session_ids uuid[];
  v_guest_ids uuid[];
begin
  if p_user_id is null then
    raise exception 'Missing user id';
  end if;

  -- Games this user created that never finished go entirely.
  select coalesce(array_agg(gs.id), '{}'::uuid[])
  into v_session_ids
  from public.game_sessions gs
  where gs.created_by = p_user_id
    and not exists (
      select 1
      from public.session_scores ss
      where ss.session_id = gs.id
        and coalesce(ss.game_locked, false)
    );

  if cardinality(v_session_ids) > 0 then
    delete from public.player_scores where session_id = any (v_session_ids);
    delete from public.session_scores where session_id = any (v_session_ids);
    delete from public.session_players where session_id = any (v_session_ids);
    delete from public.game_sessions where id = any (v_session_ids);
  end if;

  -- Guests this user created. Their seats in finished games stay, detached
  -- from the guest, with no owner and no editor: kept under their recap
  -- name, out of everyone's stats.
  select coalesce(array_agg(gp.id), '{}'::uuid[])
  into v_guest_ids
  from public.guest_profiles gp
  where gp.owner_user_id = p_user_id;

  if cardinality(v_guest_ids) > 0 then
    delete from public.player_scores where guest_profile_id = any (v_guest_ids);

    update public.session_scores ss
    set
      guest_profile_id = null,
      owner_user_id = null,
      scored_by_user_id = null,
      included_in_stats = false,
      updated_at = now()
    where ss.guest_profile_id = any (v_guest_ids)
      and coalesce(ss.game_locked, false);

    delete from public.session_scores ss
    where ss.guest_profile_id = any (v_guest_ids)
      and not coalesce(ss.game_locked, false);
  end if;

  delete from public.player_scores
  where user_id = p_user_id
     or owner_user_id = p_user_id;

  -- This user's own seats: anonymous in finished games, removed elsewhere.
  update public.session_scores ss
  set
    owner_user_id = null,
    scored_by_user_id = null,
    player_name = null,
    recap_player_name = 'Mx. Doe',
    recap_player_id = 'Mx. Doe',
    included_in_stats = false,
    updated_at = now()
  where ss.owner_user_id = p_user_id
    and ss.guest_profile_id is null
    and ss.guest_entry_id is null
    and coalesce(ss.game_locked, false);

  delete from public.session_scores ss
  where ss.owner_user_id = p_user_id
    and ss.guest_profile_id is null
    and ss.guest_entry_id is null
    and not coalesce(ss.game_locked, false);

  -- Guest seats this user entered: kept in finished games with no owner,
  -- removed from games still in progress.
  update public.session_scores ss
  set
    owner_user_id = null,
    scored_by_user_id = case when ss.scored_by_user_id = p_user_id then null else ss.scored_by_user_id end,
    updated_at = now()
  where ss.owner_user_id = p_user_id
    and (ss.guest_profile_id is not null or ss.guest_entry_id is not null)
    and coalesce(ss.game_locked, false);

  delete from public.session_scores ss
  where ss.owner_user_id = p_user_id
    and (ss.guest_profile_id is not null or ss.guest_entry_id is not null)
    and not coalesce(ss.game_locked, false);

  delete from public.session_players where user_id = p_user_id;

  update public.guest_profiles
  set linked_user_id = null
  where linked_user_id = p_user_id;

  delete from public.guest_profiles where owner_user_id = p_user_id;
  delete from public.solo_game_results where owner_user_id = p_user_id;

  -- Finished games this user created stay; game_sessions_created_by_fkey
  -- clears their creator when the profile goes.
  delete from public.profiles where id = p_user_id;
end;
$$;

revoke all on function public.delete_account_data(uuid) from public, anon, authenticated;
grant execute on function public.delete_account_data(uuid) to service_role;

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
    and (
      ss.owner_user_id is null
      or (ss.guest_profile_id is null and ss.guest_entry_id is not null)
    )
    and ss.duke_slug is not null;

  perform set_config('app.score_lifecycle', '', true);
end;
$$;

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
    included_in_stats = (
      ss.guest_profile_id is not null
      or (ss.owner_user_id is not null and ss.guest_entry_id is null)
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
    included_in_stats = (
      ss.guest_profile_id is not null
      or (ss.owner_user_id is not null and ss.guest_entry_id is null)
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

-- Finished seats detached before this change.
update public.session_scores ss
set
  owner_user_id = null,
  scored_by_user_id = null,
  included_in_stats = false,
  updated_at = now()
where ss.guest_profile_id is null
  and ss.guest_entry_id is not null
  and coalesce(ss.game_locked, false)
  and (
    ss.owner_user_id is not null
    or ss.scored_by_user_id is not null
    or coalesce(ss.included_in_stats, false)
  );

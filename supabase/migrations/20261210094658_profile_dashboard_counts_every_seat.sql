-- Profile's "Finished #N of M" and "M-player table" count the whole table.
--
-- get_profile_dashboard took each game's table size from the rows that count
-- in stats. A seat that left a finished game ("Delete My Involvement", a
-- deleted account or guest) stays in the game with its placement but out of
-- stats, so a player who finished third could read "Finished #3 of 2".
-- Table size is now one value per game: every finished seat, and never less
-- than the game's highest placement. A game finished before placements were
-- stored ranks all its finished seats by score, departed ones included,
-- rather than only the seats that count.
--
-- Same function as 20261210075404 otherwise. It still runs with the caller's
-- permissions, so a seat the caller cannot read only counts through the
-- highest placement.

create or replace function public.get_profile_dashboard()
returns jsonb
language sql
stable
set search_path = ''
as $$
  with viewer_ctx as (
    select auth.uid() as user_id
  ),
  profile_row as (
    select
      coalesce(nullif(btrim(p.display_name), ''), 'Player') as display_name
    from viewer_ctx vc
    left join public.profiles p
      on p.id = vc.user_id
  ),
  viewer_sessions as (
    select distinct
      sp.session_id
    from viewer_ctx vc
    join public.session_players sp
      on vc.user_id is not null
     and sp.user_id = vc.user_id

    union

    select distinct
      gs.id as session_id
    from viewer_ctx vc
    join public.game_sessions gs
      on vc.user_id is not null
     and gs.created_by = vc.user_id

    union

    select distinct
      ss.session_id
    from viewer_ctx vc
    join public.session_scores ss
      on vc.user_id is not null
     and (
       ss.owner_user_id = vc.user_id
       or ss.scored_by_user_id = vc.user_id
     )
  ),
  locked_scores as (
    select
      ss.id,
      ss.session_id,
      ss.owner_user_id,
      ss.guest_profile_id,
      ss.duke_slug,
      ss.score_total,
      ss.included_in_stats,
      coalesce(ss.placement, rank() over (
        partition by ss.session_id
        order by coalesce(ss.score_total, 0) desc, ss.updated_at asc nulls last, ss.id asc
      ))::int as placement,
      ss.updated_at
    from public.session_scores ss
    where coalesce(ss.game_locked, false)
  ),
  table_sizes as (
    select
      ls.session_id,
      greatest(count(*), max(ls.placement))::int as player_count
    from locked_scores ls
    group by ls.session_id
  ),
  ranked_scores as (
    select
      ls.id,
      ls.session_id,
      ls.owner_user_id,
      ls.guest_profile_id,
      ls.duke_slug,
      ls.score_total as total_score,
      ls.placement,
      ts.player_count,
      ls.updated_at
    from locked_scores ls
    join table_sizes ts
      on ts.session_id = ls.session_id
    where coalesce(ls.included_in_stats, false)
      and ls.duke_slug is not null
      and btrim(ls.duke_slug) <> ''
      and ls.duke_slug <> 'no-duke-selected'
  ),
  history_rows as (
    select
      rs.session_id,
      rs.duke_slug,
      rs.total_score,
      rs.placement as rank,
      rs.player_count,
      rs.updated_at
    from ranked_scores rs
    join viewer_ctx vc
      on vc.user_id is not null
     and rs.owner_user_id = vc.user_id
    where rs.guest_profile_id is null
  ),
  accessible_guest_ids as (
    select
      gp.id as guest_profile_id
    from viewer_ctx vc
    join public.guest_profiles gp
      on vc.user_id is not null
     and gp.owner_user_id = vc.user_id

    union

    select distinct
      ss.guest_profile_id
    from viewer_sessions vs
    join public.session_scores ss
      on ss.session_id = vs.session_id
    where ss.guest_profile_id is not null
  ),
  guest_cards as (
    select
      gp.id,
      coalesce(nullif(btrim(gp.display_name), ''), 'Guest Player') as display_name,
      gp.contact_email,
      nullif(upper(btrim(gp.public_player_id)), '') as public_player_id
    from public.guest_profiles gp
    join accessible_guest_ids ag
      on ag.guest_profile_id = gp.id
  ),
  guest_rows as (
    select
      rs.guest_profile_id,
      rs.duke_slug,
      rs.total_score,
      rs.placement
    from ranked_scores rs
    join accessible_guest_ids ag
      on ag.guest_profile_id = rs.guest_profile_id
  ),
  guest_stats as (
    select
      gr.guest_profile_id,
      count(*)::int as total_games,
      count(*) filter (where gr.placement = 1)::int as wins,
      count(*) filter (where gr.placement <> 1)::int as losses,
      round(avg(gr.total_score), 2) as avg_score,
      coalesce((
        select initcap(replace(inner_rows.duke_slug, '_', ' '))
        from guest_rows inner_rows
        where inner_rows.guest_profile_id = gr.guest_profile_id
        group by inner_rows.duke_slug
        order by count(*) desc, inner_rows.duke_slug
        limit 1
      ), '-') as top_duke
    from guest_rows gr
    group by gr.guest_profile_id
  ),
  guest_draft_badges as (
    select
      ss.guest_profile_id,
      count(*)::int as in_progress_count,
      max(ss.draft_updated_at) as last_draft_updated_at
    from public.session_scores ss
    join accessible_guest_ids ag
      on ag.guest_profile_id = ss.guest_profile_id
    where ss.draft_updated_at is not null
      and not coalesce(ss.game_locked, false)
    group by ss.guest_profile_id
  )
  select jsonb_build_object(
    'displayName',
    coalesce((select pr.display_name from profile_row pr), 'Player'),
    'summary',
    jsonb_build_object(
      'games', coalesce((select count(*) from history_rows), 0),
      'wins', coalesce((select count(*) from history_rows where rank = 1), 0),
      'avgScore', coalesce((select round(avg(total_score), 2) from history_rows), 0)
    ),
    'history',
    coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'sessionId', hr.session_id,
          'dukeSlug', hr.duke_slug,
          'totalScore', hr.total_score,
          'rank', hr.rank,
          'playerCount', hr.player_count,
          'updatedAt', hr.updated_at
        )
        order by hr.updated_at desc
      )
      from history_rows hr
    ), '[]'::jsonb),
    'sharedGuestProfiles',
    coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', gc.id,
          'display_name', gc.display_name,
          'contact_email', gc.contact_email,
          'public_player_id', gc.public_player_id,
          'wins', coalesce(gs.wins, 0),
          'losses', coalesce(gs.losses, 0),
          'topDuke', coalesce(gs.top_duke, '-'),
          'totalGames', coalesce(gs.total_games, 0),
          'avgScore', gs.avg_score,
          'inProgressCount', coalesce(gdb.in_progress_count, 0),
          'lastDraftUpdatedAt', gdb.last_draft_updated_at
        )
        order by gc.display_name, gc.id
      )
      from guest_cards gc
      left join guest_stats gs
        on gs.guest_profile_id = gc.id
      left join guest_draft_badges gdb
        on gdb.guest_profile_id = gc.id
    ), '[]'::jsonb)
  );
$$;

grant execute on function public.get_profile_dashboard() to authenticated, service_role;

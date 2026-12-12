-- Analytics read the stored game result instead of re-ranking scores.
--
-- finish_game and finish_game_with_tiebreak store every seat's placement and
-- is_winner, including the order the host picks in the tiebreak dialog.
-- Victory, the recap and get_profile_dashboard read those columns. The
-- rollups did not: rebuild_public_analytics_base, refresh_duke_input_analytics
-- and refresh_global_input_analytics ranked each game again by score, then
-- updated_at, then id. The finish stamps every row with the same updated_at,
-- so a tied top score went to whichever row had the lower uuid, and the
-- Player Stats leaderboard, duke win rates and "winning games" input profiles
-- could credit a different player from the one Victory crowned.
--
-- private.session_score_outcomes is now the one place that says how each
-- finished seat placed:
--   * placement and is_winner are the stored values. Only a row without
--     them (none should exist for a locked game) falls back to the old score
--     rank, so nothing loses its result.
--   * player_count is one value per game: every locked seat, including
--     seats left by players who used "Delete My Involvement" or deleted
--     their account, and never less than the game's highest placement (a
--     seat deleted after the finish, for example with its guest profile,
--     leaves a gap). Stored placements count those seats, so the count has
--     to as well, or finish percentiles would be wrong or below zero.
-- A departed seat is still left out of the rollups by each function's own
-- filter. Its win is no longer handed to the runner-up, because the
-- placements no longer move up when a row is filtered out.
--
-- The three functions below are the latest bodies (20260422170000 renamed by
-- 20260422183000, 20260422195000 and 20260422200000) with only the ranking
-- expressions replaced by a join to the view. The margin CTE in
-- refresh_global_input_analytics keeps its score rank: it only reads the top
-- two scores, which a tiebreak does not change.
--
-- refresh_global_input_analytics also keeps the zero-share guard from
-- 20261210081048 (points_share and global_points_share coalesced to 0), so
-- this migration does not undo it whichever of the two lands first. Apply
-- 20261210081048 before this one: applied after, it would bring back the
-- score-rank winner.
--
-- Input profiles treat non-object inputs as empty and count values above six
-- whole or fractional digits as zero.
-- The rollups are rebuilt at the end so existing games are recounted.

create or replace view private.session_score_outcomes as
with locked_scores as (
  select
    ss.id,
    ss.session_id,
    ss.placement as stored_placement,
    ss.is_winner as stored_is_winner,
    rank() over (
      partition by ss.session_id
      order by coalesce(ss.score_total, 0) desc, ss.updated_at asc nulls last, ss.id asc
    )::int as score_rank,
    count(*) over (partition by ss.session_id)::int as seat_count
  from public.session_scores ss
  where coalesce(ss.game_locked, false)
)
select
  ls.id,
  ls.session_id,
  coalesce(ls.stored_placement, ls.score_rank)::int as placement,
  coalesce(
    ls.stored_is_winner,
    coalesce(ls.stored_placement, ls.score_rank) = 1
  ) as is_winner,
  greatest(
    ls.seat_count,
    max(coalesce(ls.stored_placement, ls.score_rank)) over (partition by ls.session_id)
  )::int as player_count
from locked_scores ls;

revoke all on private.session_score_outcomes from public;
revoke all on private.session_score_outcomes from anon;
revoke all on private.session_score_outcomes from authenticated;

create or replace function private.rebuild_public_analytics_base()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  truncate table
    public.player_duke_stats_30d,
    public.player_duke_stats,
    public.player_global_stats_30d,
    public.player_global_stats,
    public.duke_global_stats;

  insert into public.player_global_stats (
    player_key,
    player_name,
    public_player_id,
    games_played,
    wins,
    podiums,
    second_places,
    third_places,
    avg_score,
    avg_finish,
    avg_finish_percentile,
    win_rate,
    podium_rate,
    player_type
  )
  with ranked_scores as (
    select
      ss.id,
      ss.session_id,
      ss.owner_user_id,
      ss.guest_profile_id,
      ss.player_name as guest_name,
      ss.duke_slug,
      ss.score_total as total_score,
      outcome.placement,
      outcome.is_winner,
      outcome.player_count,
      ss.updated_at
    from public.session_scores ss
    join private.session_score_outcomes outcome
      on outcome.id = ss.id
    where coalesce(ss.game_locked, false)
      and coalesce(ss.included_in_stats, false)
      and ss.duke_slug is not null
      and btrim(ss.duke_slug) <> ''
      and ss.duke_slug <> 'no-duke-selected'
      and (ss.owner_user_id is not null or ss.guest_profile_id is not null)
  ),
  analytics_rows as (
    select
      case
        when rs.guest_profile_id is null then 'user:' || rs.owner_user_id::text
        else 'guest:' || rs.guest_profile_id::text
      end as player_key,
      case
        when rs.guest_profile_id is null then rs.owner_user_id::text
        else rs.guest_profile_id::text
      end as player_ref_key,
      case
        when rs.guest_profile_id is null then 'user'
        else 'guest'
      end as player_type,
      case
        when rs.guest_profile_id is null then coalesce(
          nullif(btrim(p.display_name), ''),
          nullif(upper(btrim(p.public_player_id)), ''),
          'Player'
        )
        else coalesce(
          nullif(btrim(gp.display_name), ''),
          nullif(upper(btrim(gp.public_player_id)), ''),
          nullif(btrim(rs.guest_name), ''),
          'Guest Player'
        )
      end as player_name,
      case
        when rs.guest_profile_id is null then nullif(upper(btrim(p.public_player_id)), '')
        else nullif(upper(btrim(gp.public_player_id)), '')
      end as public_player_id,
      rs.duke_slug,
      rs.total_score,
      rs.placement,
      rs.is_winner,
      rs.player_count,
      case
        when rs.player_count <= 1 then 100::numeric
        else round(
          (1 - ((rs.placement - 1)::numeric / nullif((rs.player_count - 1)::numeric, 0))) * 100::numeric,
          2
        )
      end as finish_percentile,
      rs.updated_at
    from ranked_scores rs
    left join public.profiles p
      on p.id = rs.owner_user_id
     and rs.guest_profile_id is null
    left join public.guest_profiles gp
      on gp.id = rs.guest_profile_id
  )
  select
    ar.player_key,
    max(ar.player_name) as player_name,
    max(ar.public_player_id) as public_player_id,
    count(*)::int as games_played,
    count(*) filter (where ar.is_winner)::int as wins,
    count(*) filter (where ar.placement <= 3)::int as podiums,
    count(*) filter (where ar.placement = 2)::int as second_places,
    count(*) filter (where ar.placement = 3)::int as third_places,
    round(avg(ar.total_score), 2) as avg_score,
    round(avg(ar.placement::numeric), 2) as avg_finish,
    round(avg(ar.finish_percentile), 2) as avg_finish_percentile,
    round((count(*) filter (where ar.is_winner)::numeric / nullif(count(*), 0)::numeric) * 100::numeric, 2) as win_rate,
    round((count(*) filter (where ar.placement <= 3)::numeric / nullif(count(*), 0)::numeric) * 100::numeric, 2) as podium_rate,
    max(ar.player_type) as player_type
  from analytics_rows ar
  group by ar.player_key;

  insert into public.player_global_stats_30d (
    player_key,
    player_name,
    public_player_id,
    games_played,
    wins,
    podiums,
    second_places,
    third_places,
    avg_score,
    avg_finish,
    avg_finish_percentile,
    win_rate,
    podium_rate,
    player_type
  )
  with ranked_scores as (
    select
      ss.id,
      ss.session_id,
      ss.owner_user_id,
      ss.guest_profile_id,
      ss.player_name as guest_name,
      ss.duke_slug,
      ss.score_total as total_score,
      outcome.placement,
      outcome.is_winner,
      outcome.player_count,
      ss.updated_at
    from public.session_scores ss
    join private.session_score_outcomes outcome
      on outcome.id = ss.id
    where coalesce(ss.game_locked, false)
      and coalesce(ss.included_in_stats, false)
      and ss.duke_slug is not null
      and btrim(ss.duke_slug) <> ''
      and ss.duke_slug <> 'no-duke-selected'
      and (ss.owner_user_id is not null or ss.guest_profile_id is not null)
  ),
  analytics_rows as (
    select
      case
        when rs.guest_profile_id is null then 'user:' || rs.owner_user_id::text
        else 'guest:' || rs.guest_profile_id::text
      end as player_key,
      case
        when rs.guest_profile_id is null then rs.owner_user_id::text
        else rs.guest_profile_id::text
      end as player_ref_key,
      case
        when rs.guest_profile_id is null then 'user'
        else 'guest'
      end as player_type,
      case
        when rs.guest_profile_id is null then coalesce(
          nullif(btrim(p.display_name), ''),
          nullif(upper(btrim(p.public_player_id)), ''),
          'Player'
        )
        else coalesce(
          nullif(btrim(gp.display_name), ''),
          nullif(upper(btrim(gp.public_player_id)), ''),
          nullif(btrim(rs.guest_name), ''),
          'Guest Player'
        )
      end as player_name,
      case
        when rs.guest_profile_id is null then nullif(upper(btrim(p.public_player_id)), '')
        else nullif(upper(btrim(gp.public_player_id)), '')
      end as public_player_id,
      rs.duke_slug,
      rs.total_score,
      rs.placement,
      rs.is_winner,
      rs.player_count,
      case
        when rs.player_count <= 1 then 100::numeric
        else round(
          (1 - ((rs.placement - 1)::numeric / nullif((rs.player_count - 1)::numeric, 0))) * 100::numeric,
          2
        )
      end as finish_percentile,
      rs.updated_at
    from ranked_scores rs
    left join public.profiles p
      on p.id = rs.owner_user_id
     and rs.guest_profile_id is null
    left join public.guest_profiles gp
      on gp.id = rs.guest_profile_id
  )
  select
    ar.player_key,
    max(ar.player_name) as player_name,
    max(ar.public_player_id) as public_player_id,
    count(*)::int as games_played,
    count(*) filter (where ar.is_winner)::int as wins,
    count(*) filter (where ar.placement <= 3)::int as podiums,
    count(*) filter (where ar.placement = 2)::int as second_places,
    count(*) filter (where ar.placement = 3)::int as third_places,
    round(avg(ar.total_score), 2) as avg_score,
    round(avg(ar.placement::numeric), 2) as avg_finish,
    round(avg(ar.finish_percentile), 2) as avg_finish_percentile,
    round((count(*) filter (where ar.is_winner)::numeric / nullif(count(*), 0)::numeric) * 100::numeric, 2) as win_rate,
    round((count(*) filter (where ar.placement <= 3)::numeric / nullif(count(*), 0)::numeric) * 100::numeric, 2) as podium_rate,
    max(ar.player_type) as player_type
  from analytics_rows ar
  where ar.updated_at >= now() - interval '30 days'
  group by ar.player_key;

  insert into public.player_duke_stats (
    player_key,
    player_name,
    public_player_id,
    duke_slug,
    games_played,
    wins,
    podiums,
    avg_score,
    avg_finish,
    avg_finish_percentile,
    win_rate,
    podium_rate,
    player_type
  )
  with ranked_scores as (
    select
      ss.id,
      ss.session_id,
      ss.owner_user_id,
      ss.guest_profile_id,
      ss.player_name as guest_name,
      ss.duke_slug,
      ss.score_total as total_score,
      outcome.placement,
      outcome.is_winner,
      outcome.player_count,
      ss.updated_at
    from public.session_scores ss
    join private.session_score_outcomes outcome
      on outcome.id = ss.id
    where coalesce(ss.game_locked, false)
      and coalesce(ss.included_in_stats, false)
      and ss.duke_slug is not null
      and btrim(ss.duke_slug) <> ''
      and ss.duke_slug <> 'no-duke-selected'
      and (ss.owner_user_id is not null or ss.guest_profile_id is not null)
  ),
  analytics_rows as (
    select
      case
        when rs.guest_profile_id is null then 'user:' || rs.owner_user_id::text
        else 'guest:' || rs.guest_profile_id::text
      end as player_key,
      case
        when rs.guest_profile_id is null then rs.owner_user_id::text
        else rs.guest_profile_id::text
      end as player_ref_key,
      case
        when rs.guest_profile_id is null then 'user'
        else 'guest'
      end as player_type,
      case
        when rs.guest_profile_id is null then coalesce(
          nullif(btrim(p.display_name), ''),
          nullif(upper(btrim(p.public_player_id)), ''),
          'Player'
        )
        else coalesce(
          nullif(btrim(gp.display_name), ''),
          nullif(upper(btrim(gp.public_player_id)), ''),
          nullif(btrim(rs.guest_name), ''),
          'Guest Player'
        )
      end as player_name,
      case
        when rs.guest_profile_id is null then nullif(upper(btrim(p.public_player_id)), '')
        else nullif(upper(btrim(gp.public_player_id)), '')
      end as public_player_id,
      rs.duke_slug,
      rs.total_score,
      rs.placement,
      rs.is_winner,
      rs.player_count,
      case
        when rs.player_count <= 1 then 100::numeric
        else round(
          (1 - ((rs.placement - 1)::numeric / nullif((rs.player_count - 1)::numeric, 0))) * 100::numeric,
          2
        )
      end as finish_percentile,
      rs.updated_at
    from ranked_scores rs
    left join public.profiles p
      on p.id = rs.owner_user_id
     and rs.guest_profile_id is null
    left join public.guest_profiles gp
      on gp.id = rs.guest_profile_id
  )
  select
    ar.player_key,
    max(ar.player_name) as player_name,
    max(ar.public_player_id) as public_player_id,
    ar.duke_slug,
    count(*)::int as games_played,
    count(*) filter (where ar.is_winner)::int as wins,
    count(*) filter (where ar.placement <= 3)::int as podiums,
    round(avg(ar.total_score), 2) as avg_score,
    round(avg(ar.placement::numeric), 2) as avg_finish,
    round(avg(ar.finish_percentile), 2) as avg_finish_percentile,
    round((count(*) filter (where ar.is_winner)::numeric / nullif(count(*), 0)::numeric) * 100::numeric, 2) as win_rate,
    round((count(*) filter (where ar.placement <= 3)::numeric / nullif(count(*), 0)::numeric) * 100::numeric, 2) as podium_rate,
    max(ar.player_type) as player_type
  from analytics_rows ar
  group by ar.player_key, ar.duke_slug;

  insert into public.player_duke_stats_30d (
    player_key,
    player_name,
    public_player_id,
    duke_slug,
    games_played,
    wins,
    podiums,
    avg_score,
    avg_finish,
    avg_finish_percentile,
    win_rate,
    podium_rate,
    player_type
  )
  with ranked_scores as (
    select
      ss.id,
      ss.session_id,
      ss.owner_user_id,
      ss.guest_profile_id,
      ss.player_name as guest_name,
      ss.duke_slug,
      ss.score_total as total_score,
      outcome.placement,
      outcome.is_winner,
      outcome.player_count,
      ss.updated_at
    from public.session_scores ss
    join private.session_score_outcomes outcome
      on outcome.id = ss.id
    where coalesce(ss.game_locked, false)
      and coalesce(ss.included_in_stats, false)
      and ss.duke_slug is not null
      and btrim(ss.duke_slug) <> ''
      and ss.duke_slug <> 'no-duke-selected'
      and (ss.owner_user_id is not null or ss.guest_profile_id is not null)
  ),
  analytics_rows as (
    select
      case
        when rs.guest_profile_id is null then 'user:' || rs.owner_user_id::text
        else 'guest:' || rs.guest_profile_id::text
      end as player_key,
      case
        when rs.guest_profile_id is null then rs.owner_user_id::text
        else rs.guest_profile_id::text
      end as player_ref_key,
      case
        when rs.guest_profile_id is null then 'user'
        else 'guest'
      end as player_type,
      case
        when rs.guest_profile_id is null then coalesce(
          nullif(btrim(p.display_name), ''),
          nullif(upper(btrim(p.public_player_id)), ''),
          'Player'
        )
        else coalesce(
          nullif(btrim(gp.display_name), ''),
          nullif(upper(btrim(gp.public_player_id)), ''),
          nullif(btrim(rs.guest_name), ''),
          'Guest Player'
        )
      end as player_name,
      case
        when rs.guest_profile_id is null then nullif(upper(btrim(p.public_player_id)), '')
        else nullif(upper(btrim(gp.public_player_id)), '')
      end as public_player_id,
      rs.duke_slug,
      rs.total_score,
      rs.placement,
      rs.is_winner,
      rs.player_count,
      case
        when rs.player_count <= 1 then 100::numeric
        else round(
          (1 - ((rs.placement - 1)::numeric / nullif((rs.player_count - 1)::numeric, 0))) * 100::numeric,
          2
        )
      end as finish_percentile,
      rs.updated_at
    from ranked_scores rs
    left join public.profiles p
      on p.id = rs.owner_user_id
     and rs.guest_profile_id is null
    left join public.guest_profiles gp
      on gp.id = rs.guest_profile_id
  )
  select
    ar.player_key,
    max(ar.player_name) as player_name,
    max(ar.public_player_id) as public_player_id,
    ar.duke_slug,
    count(*)::int as games_played,
    count(*) filter (where ar.is_winner)::int as wins,
    count(*) filter (where ar.placement <= 3)::int as podiums,
    round(avg(ar.total_score), 2) as avg_score,
    round(avg(ar.placement::numeric), 2) as avg_finish,
    round(avg(ar.finish_percentile), 2) as avg_finish_percentile,
    round((count(*) filter (where ar.is_winner)::numeric / nullif(count(*), 0)::numeric) * 100::numeric, 2) as win_rate,
    round((count(*) filter (where ar.placement <= 3)::numeric / nullif(count(*), 0)::numeric) * 100::numeric, 2) as podium_rate,
    max(ar.player_type) as player_type
  from analytics_rows ar
  where ar.updated_at >= now() - interval '30 days'
  group by ar.player_key, ar.duke_slug;

  insert into public.duke_global_stats (
    duke_slug,
    games_played,
    avg_score,
    avg_score_per_player,
    win_percentage,
    second_percentage,
    third_percentage,
    best_score,
    most_wins_player_type,
    most_wins_player_key,
    wins_with_duke,
    best_avg_player_type,
    best_avg_player_key,
    avg_with_duke,
    most_wins_player_name,
    best_avg_player_name
  )
  with ranked_scores as (
    select
      ss.id,
      ss.session_id,
      ss.owner_user_id,
      ss.guest_profile_id,
      ss.player_name as guest_name,
      ss.duke_slug,
      ss.score_total as total_score,
      outcome.placement,
      outcome.is_winner,
      outcome.player_count,
      ss.updated_at
    from public.session_scores ss
    join private.session_score_outcomes outcome
      on outcome.id = ss.id
    where coalesce(ss.game_locked, false)
      and coalesce(ss.included_in_stats, false)
      and ss.duke_slug is not null
      and btrim(ss.duke_slug) <> ''
      and ss.duke_slug <> 'no-duke-selected'
      and (ss.owner_user_id is not null or ss.guest_profile_id is not null)
  ),
  analytics_rows as (
    select
      case
        when rs.guest_profile_id is null then 'user:' || rs.owner_user_id::text
        else 'guest:' || rs.guest_profile_id::text
      end as player_key,
      case
        when rs.guest_profile_id is null then rs.owner_user_id::text
        else rs.guest_profile_id::text
      end as player_ref_key,
      case
        when rs.guest_profile_id is null then 'user'
        else 'guest'
      end as player_type,
      case
        when rs.guest_profile_id is null then coalesce(
          nullif(btrim(p.display_name), ''),
          nullif(upper(btrim(p.public_player_id)), ''),
          'Player'
        )
        else coalesce(
          nullif(btrim(gp.display_name), ''),
          nullif(upper(btrim(gp.public_player_id)), ''),
          nullif(btrim(rs.guest_name), ''),
          'Guest Player'
        )
      end as player_name,
      case
        when rs.guest_profile_id is null then nullif(upper(btrim(p.public_player_id)), '')
        else nullif(upper(btrim(gp.public_player_id)), '')
      end as public_player_id,
      rs.duke_slug,
      rs.total_score,
      rs.placement,
      rs.is_winner,
      rs.player_count,
      case
        when rs.player_count <= 1 then 100::numeric
        else round(
          (1 - ((rs.placement - 1)::numeric / nullif((rs.player_count - 1)::numeric, 0))) * 100::numeric,
          2
        )
      end as finish_percentile,
      rs.updated_at
    from ranked_scores rs
    left join public.profiles p
      on p.id = rs.owner_user_id
     and rs.guest_profile_id is null
    left join public.guest_profiles gp
      on gp.id = rs.guest_profile_id
  ),
  duke_rollup as (
    select
      ar.duke_slug,
      count(*)::int as games_played,
      round(avg(ar.total_score), 2) as avg_score,
      round(avg(ar.total_score::numeric / nullif(ar.player_count, 0)::numeric), 2) as avg_score_per_player,
      round(avg(case when ar.placement = 1 then 1.0 else 0.0 end) * 100::numeric, 2) as win_percentage,
      round(avg(case when ar.placement = 2 then 1.0 else 0.0 end) * 100::numeric, 2) as second_percentage,
      round(avg(case when ar.placement = 3 then 1.0 else 0.0 end) * 100::numeric, 2) as third_percentage,
      max(ar.total_score)::int as best_score
    from analytics_rows ar
    group by ar.duke_slug
  ),
  wins_by_player as (
    select
      ar.duke_slug,
      ar.player_type,
      ar.player_ref_key,
      max(ar.player_name) as player_name,
      count(*) filter (where ar.placement = 1)::int as wins_with_duke
    from analytics_rows ar
    group by ar.duke_slug, ar.player_type, ar.player_ref_key
  ),
  avg_by_player as (
    select
      ar.duke_slug,
      ar.player_type,
      ar.player_ref_key,
      max(ar.player_name) as player_name,
      round(avg(ar.total_score), 2) as avg_with_duke
    from analytics_rows ar
    group by ar.duke_slug, ar.player_type, ar.player_ref_key
  ),
  top_winner as (
    select distinct on (wbp.duke_slug)
      wbp.duke_slug,
      wbp.player_type as most_wins_player_type,
      wbp.player_ref_key as most_wins_player_key,
      wbp.player_name as most_wins_player_name,
      wbp.wins_with_duke
    from wins_by_player wbp
    order by
      wbp.duke_slug,
      wbp.wins_with_duke desc,
      wbp.player_name,
      wbp.player_ref_key
  ),
  top_avg as (
    select distinct on (abp.duke_slug)
      abp.duke_slug,
      abp.player_type as best_avg_player_type,
      abp.player_ref_key as best_avg_player_key,
      abp.player_name as best_avg_player_name,
      abp.avg_with_duke
    from avg_by_player abp
    order by
      abp.duke_slug,
      abp.avg_with_duke desc,
      abp.player_name,
      abp.player_ref_key
  )
  select
    dr.duke_slug,
    dr.games_played,
    dr.avg_score,
    dr.avg_score_per_player,
    dr.win_percentage,
    dr.second_percentage,
    dr.third_percentage,
    dr.best_score,
    tw.most_wins_player_type,
    tw.most_wins_player_key,
    tw.wins_with_duke,
    ta.best_avg_player_type,
    ta.best_avg_player_key,
    ta.avg_with_duke,
    tw.most_wins_player_name,
    ta.best_avg_player_name
  from duke_rollup dr
  left join top_winner tw
    on tw.duke_slug = dr.duke_slug
  left join top_avg ta
    on ta.duke_slug = dr.duke_slug;
end;
$$;

create or replace function private.refresh_duke_input_analytics()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.duke_input_stat_profiles (
    duke_slug,
    stat_key,
    profile_scope,
    games_sample,
    avg_input,
    avg_points_generated,
    points_share,
    global_points_share,
    share_delta_vs_global
  )
  with ranked_scores as (
    select
      ss.id,
      ss.duke_slug,
      outcome.is_winner,
      case
        when jsonb_typeof(ss.inputs) = 'object' then ss.inputs
        else '{}'::jsonb
      end as inputs
    from public.session_scores ss
    join private.session_score_outcomes outcome
      on outcome.id = ss.id
    where coalesce(ss.game_locked, false)
      and coalesce(ss.included_in_stats, false)
      and ss.duke_slug is not null
      and btrim(ss.duke_slug) <> ''
      and ss.duke_slug <> 'no-duke-selected'
      and (ss.owner_user_id is not null or ss.guest_profile_id is not null)
  ),
  extracted_inputs as (
    select
      rs.id as session_score_id,
      rs.duke_slug,
      rs.is_winner,
      rules.stat_key,
      rules.multiplier,
      rules.scoring_mode,
      coalesce(
        case
          when stat_entry.value is not null
            and (stat_entry.value #>> '{}') ~ '^-?[0-9]{1,6}(\.[0-9]{1,6})?$'
            then (stat_entry.value #>> '{}')::numeric
          else 0::numeric
        end,
        0::numeric
      ) as input_value
    from ranked_scores rs
    join private.duke_score_rules rules
      on rules.duke_slug = rs.duke_slug
    left join lateral (
      select entry.value
      from jsonb_each(rs.inputs) as entry(key, value)
      where entry.key = rules.stat_key
    ) as stat_entry
      on true
  ),
  scored_inputs as (
    select
      ei.session_score_id,
      ei.duke_slug,
      ei.is_winner,
      ei.stat_key,
      greatest(ei.input_value, 0::numeric) as input_value,
      case
        when ei.scoring_mode = 'division'
          then floor(greatest(ei.input_value, 0::numeric) / nullif(ei.multiplier::numeric, 0))
        else greatest(ei.input_value, 0::numeric) * ei.multiplier::numeric
      end as points_generated
    from extracted_inputs ei
  ),
  profile_rows as (
    select
      si.session_score_id,
      si.duke_slug,
      si.stat_key,
      'all_games'::text as profile_scope,
      si.input_value,
      si.points_generated
    from scored_inputs si
    union all
    select
      si.session_score_id,
      si.duke_slug,
      si.stat_key,
      'winning_games'::text as profile_scope,
      si.input_value,
      si.points_generated
    from scored_inputs si
    where si.is_winner
  ),
  duke_stat_aggregates as (
    select
      pr.duke_slug,
      pr.stat_key,
      pr.profile_scope,
      count(*)::int as games_sample,
      round(avg(pr.input_value), 2) as avg_input,
      round(avg(pr.points_generated), 2) as avg_points_generated,
      coalesce(sum(pr.points_generated), 0::numeric) as total_points_generated
    from profile_rows pr
    group by pr.duke_slug, pr.stat_key, pr.profile_scope
  ),
  duke_scope_totals as (
    select
      pr.duke_slug,
      pr.profile_scope,
      coalesce(sum(pr.points_generated), 0::numeric) as total_points_generated
    from profile_rows pr
    group by pr.duke_slug, pr.profile_scope
  ),
  global_stat_aggregates as (
    select
      pr.stat_key,
      pr.profile_scope,
      coalesce(sum(pr.points_generated), 0::numeric) as total_points_generated
    from profile_rows pr
    group by pr.stat_key, pr.profile_scope
  ),
  global_scope_totals as (
    select
      pr.profile_scope,
      coalesce(sum(pr.points_generated), 0::numeric) as total_points_generated
    from profile_rows pr
    group by pr.profile_scope
  ),
  final_rows as (
    select
      dsa.duke_slug,
      dsa.stat_key,
      dsa.profile_scope,
      dsa.games_sample,
      dsa.avg_input,
      dsa.avg_points_generated,
      round(
        (dsa.total_points_generated / nullif(dst.total_points_generated, 0)) * 100::numeric,
        2
      ) as points_share,
      round(
        (coalesce(gsa.total_points_generated, 0::numeric) / nullif(gst.total_points_generated, 0)) * 100::numeric,
        2
      ) as global_points_share
    from duke_stat_aggregates dsa
    join duke_scope_totals dst
      on dst.duke_slug = dsa.duke_slug
     and dst.profile_scope = dsa.profile_scope
    left join global_stat_aggregates gsa
      on gsa.stat_key = dsa.stat_key
     and gsa.profile_scope = dsa.profile_scope
    left join global_scope_totals gst
      on gst.profile_scope = dsa.profile_scope
  )
  select
    fr.duke_slug,
    fr.stat_key,
    fr.profile_scope,
    fr.games_sample,
    coalesce(fr.avg_input, 0),
    coalesce(fr.avg_points_generated, 0),
    coalesce(fr.points_share, 0),
    coalesce(fr.global_points_share, 0),
    round(coalesce(fr.points_share, 0) - coalesce(fr.global_points_share, 0), 2) as share_delta_vs_global
  from final_rows fr;

  with usual_ranked as (
    select
      dip.duke_slug,
      dip.stat_key,
      dip.points_share,
      row_number() over (
        partition by dip.duke_slug
        order by dip.points_share desc, dip.avg_points_generated desc, dip.stat_key
      ) as row_number
    from public.duke_input_stat_profiles dip
    where dip.profile_scope = 'all_games'
  ),
  winning_ranked as (
    select
      dip.duke_slug,
      dip.stat_key,
      dip.share_delta_vs_global,
      row_number() over (
        partition by dip.duke_slug
        order by dip.share_delta_vs_global desc, dip.points_share desc, dip.stat_key
      ) as row_number
    from public.duke_input_stat_profiles dip
    where dip.profile_scope = 'winning_games'
      and dip.share_delta_vs_global > 0
  ),
  ranked_teasers as (
    select
      dgs.duke_slug,
      ur.stat_key as top_input_stat_key,
      ur.points_share as top_input_points_share,
      wr.stat_key as winning_edge_stat_key,
      wr.share_delta_vs_global as winning_edge_share_delta
    from public.duke_global_stats dgs
    left join usual_ranked ur
      on ur.duke_slug = dgs.duke_slug
     and ur.row_number = 1
    left join winning_ranked wr
      on wr.duke_slug = dgs.duke_slug
     and wr.row_number = 1
  )
  update public.duke_global_stats dgs
  set
    top_input_stat_key = ranked_teasers.top_input_stat_key,
    top_input_points_share = ranked_teasers.top_input_points_share,
    winning_edge_stat_key = ranked_teasers.winning_edge_stat_key,
    winning_edge_share_delta = ranked_teasers.winning_edge_share_delta
  from ranked_teasers
  where dgs.duke_slug = ranked_teasers.duke_slug;
end;
$$;

create or replace function private.refresh_global_input_analytics()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.global_input_stat_profiles (
    stat_key,
    profile_scope,
    games_sample,
    avg_input,
    avg_points_generated,
    points_share,
    global_points_share,
    share_delta_vs_global
  )
  with ranked_scores as (
    select
      ss.id,
      ss.session_id,
      ss.duke_slug,
      outcome.is_winner,
      case
        when jsonb_typeof(ss.inputs) = 'object' then ss.inputs
        else '{}'::jsonb
      end as inputs
    from public.session_scores ss
    join private.session_score_outcomes outcome
      on outcome.id = ss.id
    where coalesce(ss.game_locked, false)
      and coalesce(ss.included_in_stats, false)
      and ss.duke_slug is not null
      and btrim(ss.duke_slug) <> ''
      and ss.duke_slug <> 'no-duke-selected'
      and (ss.owner_user_id is not null or ss.guest_profile_id is not null)
  ),
  extracted_inputs as (
    select
      rs.id as session_score_id,
      rs.is_winner,
      rules.stat_key,
      rules.multiplier,
      rules.scoring_mode,
      coalesce(
        case
          when stat_entry.value is not null
            and (stat_entry.value #>> '{}') ~ '^-?[0-9]{1,6}(\.[0-9]{1,6})?$'
            then (stat_entry.value #>> '{}')::numeric
          else 0::numeric
        end,
        0::numeric
      ) as input_value
    from ranked_scores rs
    join private.duke_score_rules rules
      on rules.duke_slug = rs.duke_slug
    left join lateral (
      select entry.value
      from jsonb_each(rs.inputs) as entry(key, value)
      where entry.key = rules.stat_key
    ) as stat_entry
      on true
  ),
  scored_inputs as (
    select
      ei.session_score_id,
      ei.is_winner,
      ei.stat_key,
      greatest(ei.input_value, 0::numeric) as input_value,
      case
        when ei.scoring_mode = 'division'
          then floor(greatest(ei.input_value, 0::numeric) / nullif(ei.multiplier::numeric, 0))
        else greatest(ei.input_value, 0::numeric) * ei.multiplier::numeric
      end as points_generated
    from extracted_inputs ei
  ),
  profile_rows as (
    select
      si.session_score_id,
      si.stat_key,
      'all_games'::text as profile_scope,
      si.input_value,
      si.points_generated
    from scored_inputs si
    union all
    select
      si.session_score_id,
      si.stat_key,
      'winning_games'::text as profile_scope,
      si.input_value,
      si.points_generated
    from scored_inputs si
    where si.is_winner
  ),
  global_stat_aggregates as (
    select
      pr.stat_key,
      pr.profile_scope,
      count(*)::int as games_sample,
      round(avg(pr.input_value), 2) as avg_input,
      round(avg(pr.points_generated), 2) as avg_points_generated,
      coalesce(sum(pr.points_generated), 0::numeric) as total_points_generated
    from profile_rows pr
    group by pr.stat_key, pr.profile_scope
  ),
  global_scope_totals as (
    select
      pr.profile_scope,
      coalesce(sum(pr.points_generated), 0::numeric) as total_points_generated
    from profile_rows pr
    group by pr.profile_scope
  )
  select
    gsa.stat_key,
    gsa.profile_scope,
    gsa.games_sample,
    coalesce(gsa.avg_input, 0),
    coalesce(gsa.avg_points_generated, 0),
    coalesce(
      round(
        (gsa.total_points_generated / nullif(gst.total_points_generated, 0)) * 100::numeric,
        2
      ),
      0
    ) as points_share,
    coalesce(
      round(
        (gsa.total_points_generated / nullif(gst.total_points_generated, 0)) * 100::numeric,
        2
      ),
      0
    ) as global_points_share,
    0::numeric(10, 2) as share_delta_vs_global
  from global_stat_aggregates gsa
  left join global_scope_totals gst
    on gst.profile_scope = gsa.profile_scope;

  insert into public.global_game_margin_stats (
    margin_bucket,
    tables_sample,
    tables_with_margin,
    share_percentage
  )
  with ranked_scores as (
    select
      ss.session_id,
      coalesce(ss.score_total, 0)::numeric as total_score,
      rank() over (
        partition by ss.session_id
        order by coalesce(ss.score_total, 0) desc, ss.updated_at asc nulls last, ss.id asc
      )::int as placement
    from public.session_scores ss
    where coalesce(ss.game_locked, false)
      and coalesce(ss.included_in_stats, false)
      and ss.duke_slug is not null
      and btrim(ss.duke_slug) <> ''
      and ss.duke_slug <> 'no-duke-selected'
      and (ss.owner_user_id is not null or ss.guest_profile_id is not null)
  ),
  session_top_scores as (
    select
      rs.session_id,
      max(case when rs.placement = 1 then rs.total_score end) as top_score,
      max(case when rs.placement = 2 then rs.total_score end) as second_score,
      count(*)::int as player_count
    from ranked_scores rs
    group by rs.session_id
    having count(*) > 1
  ),
  session_margins as (
    select
      sts.session_id,
      greatest(coalesce(sts.top_score, 0) - coalesce(sts.second_score, 0), 0)::numeric as margin
    from session_top_scores sts
    where sts.second_score is not null
  ),
  thresholds as (
    select 'lte_3'::text as margin_bucket, 3::numeric as max_margin
    union all
    select 'lte_5'::text as margin_bucket, 5::numeric as max_margin
  )
  select
    thresholds.margin_bucket,
    count(session_margins.session_id)::int as tables_sample,
    count(session_margins.session_id) filter (
      where session_margins.margin <= thresholds.max_margin
    )::int as tables_with_margin,
    coalesce(
      round(
        (
          count(session_margins.session_id) filter (
            where session_margins.margin <= thresholds.max_margin
          )::numeric / nullif(count(session_margins.session_id), 0)::numeric
        ) * 100::numeric,
        2
      ),
      0
    ) as share_percentage
  from thresholds
  left join session_margins
    on true
  group by thresholds.margin_bucket, thresholds.max_margin
  order by thresholds.max_margin asc;
end;
$$;

select private.rebuild_public_analytics();

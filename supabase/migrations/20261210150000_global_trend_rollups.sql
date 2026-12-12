-- Global Trends and Duke Stats label several cards as global, but the app
-- built them on the phone from session_scores, which RLS limits to games the
-- viewer sat in: the Meta Snapshot, Game Shape Over Time, the "Top Category"
-- tile, the Input Mix heatmap, Score Volatility and the "Where <duke>'s Points
-- Come From" card. The Tier List and tiles beside them come from the global
-- rollups, so the screen mixed "everyone" with "your games". The phone also
-- downloaded every visible locked row with its inputs JSON on each visit and
-- player-count chip tap, and that query had no included_in_stats filter.
--
-- This migration computes those figures in the analytics rebuild, like the
-- other rollups, into three small tables the app reads directly:
--
--   duke_trend_stats      one row per duke and table size: score sums for
--                         volatility, average category shares for the input
--                         mix, and category points for all games and wins.
--                         Every column is a sum, count, min or max, so the
--                         app can add the rows a player-count chip selects.
--   duke_recent_stats     games and score sum per duke per UTC hour, for the
--                         last 8 days. The Meta Snapshot adds up the hours of
--                         the last 7 days, so its window rolls to the hour.
--   global_shape_monthly  average category shares per UTC month.
--
-- Seats count exactly as in the other rollups: locked, included in stats,
-- with a duke, and owned by a user or a guest. Table size and the winner come
-- from private.session_score_outcomes (20261210140000), so the player-count
-- chips and the wins split agree with the leaderboards and Victory.
--
-- Rollout order: apply after 20261210140000, and before any app build that
-- reads these tables reaches phones. Builds already installed read
-- session_scores and are unaffected by this migration.
--
-- Category points follow the app's computeGameCategoryBreakdown
-- (lib/score-category-breakdown.ts): resources score
-- floor(sum of the resource inputs the duke scores / the duke's resource
-- divisor), where the divisor is the first positive multiplier among gold,
-- fight and magic; every other input scores input * multiplier and is filed
-- under its analytics category. Inputs count when they are JSON numbers or
-- plain decimal strings (the app writes whole numbers); anything else,
-- including text the numeric type would reject, counts as 0, because an error
-- here would abort the finish that triggered the rebuild. The existing
-- duke_input_stat_profiles divide each resource separately, which is not how a
-- score is counted, so they are not reused here.

create or replace view private.session_score_categories as
with stat_categories (stat_key, category) as (
  values
    ('gold', 'resources'),
    ('magic', 'resources'),
    ('fight', 'resources'),
    ('vp', 'vp'),
    ('hammer', 'symbols'),
    ('helmet', 'symbols'),
    ('key', 'symbols'),
    ('holy', 'symbols'),
    ('bossCount', 'monsterSymbols'),
    ('lieutenantCount', 'monsterSymbols'),
    ('beastCount', 'monsterSymbols'),
    ('minionCount', 'monsterSymbols'),
    ('citizenCount', 'counts'),
    ('monstersCount', 'counts'),
    ('domainCount', 'counts'),
    ('monsterPoints', 'points'),
    ('domainPoints', 'points')
),
counted_seats as (
  select
    ss.id,
    ss.duke_slug,
    coalesce(ss.score_total, 0)::numeric as score,
    ss.updated_at,
    coalesce(ss.inputs, '{}'::jsonb) as inputs,
    outcome.is_winner,
    outcome.player_count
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
rule_inputs as (
  select
    seat.id,
    rules.stat_key,
    categories.category,
    rules.multiplier::numeric as multiplier,
    greatest(
      case
        -- Lengths are capped so a huge value cannot overflow the arithmetic,
        -- and only ASCII spaces are allowed around a string, because \s also
        -- matches Unicode spaces that btrim and ::numeric do not accept.
        when jsonb_typeof(seat.inputs -> rules.stat_key) = 'number'
          and length(seat.inputs ->> rules.stat_key) <= 15
          then (seat.inputs ->> rules.stat_key)::numeric
        when jsonb_typeof(seat.inputs -> rules.stat_key) = 'string'
          and (seat.inputs ->> rules.stat_key) ~ '^[ \t\r\n]*-?[0-9]{1,9}(\.[0-9]{1,6})?[ \t\r\n]*$'
          then btrim(seat.inputs ->> rules.stat_key, E' \t\r\n')::numeric
        else 0::numeric
      end,
      0::numeric
    ) as input_value
  from counted_seats seat
  join private.duke_score_rules rules
    on rules.duke_slug = seat.duke_slug
  join stat_categories categories
    on categories.stat_key = rules.stat_key
  where rules.multiplier > 0
),
seat_sums as (
  select
    ri.id,
    coalesce(
      max(ri.multiplier) filter (where ri.stat_key = 'gold'),
      max(ri.multiplier) filter (where ri.stat_key = 'fight'),
      max(ri.multiplier) filter (where ri.stat_key = 'magic')
    ) as resource_divisor,
    coalesce(sum(ri.input_value) filter (where ri.category = 'resources'), 0) as resource_input_total,
    coalesce(sum(ri.input_value * ri.multiplier) filter (where ri.category = 'symbols'), 0) as symbols_pts,
    coalesce(sum(ri.input_value * ri.multiplier) filter (where ri.category = 'monsterSymbols'), 0) as monster_symbols_pts,
    coalesce(sum(ri.input_value * ri.multiplier) filter (where ri.category = 'counts'), 0) as counts_pts,
    coalesce(sum(ri.input_value * ri.multiplier) filter (where ri.category = 'points'), 0) as points_pts,
    coalesce(sum(ri.input_value * ri.multiplier) filter (where ri.category = 'vp'), 0) as vp_pts
  from rule_inputs ri
  group by ri.id
),
seat_points as (
  select
    seat.id,
    seat.duke_slug,
    seat.player_count,
    coalesce(seat.is_winner, false) as is_winner,
    seat.score,
    seat.updated_at,
    case
      when coalesce(sums.resource_divisor, 0) > 0
        then floor(sums.resource_input_total / sums.resource_divisor)
      else 0::numeric
    end as resources_pts,
    coalesce(sums.symbols_pts, 0::numeric) as symbols_pts,
    coalesce(sums.monster_symbols_pts, 0::numeric) as monster_symbols_pts,
    coalesce(sums.counts_pts, 0::numeric) as counts_pts,
    coalesce(sums.points_pts, 0::numeric) as points_pts,
    coalesce(sums.vp_pts, 0::numeric) as vp_pts
  from counted_seats seat
  left join seat_sums sums
    on sums.id = seat.id
)
select
  sp.id,
  sp.duke_slug,
  sp.player_count,
  sp.is_winner,
  sp.score,
  sp.updated_at,
  sp.resources_pts,
  sp.symbols_pts,
  sp.monster_symbols_pts,
  sp.counts_pts,
  sp.points_pts,
  sp.vp_pts,
  sp.resources_pts + sp.symbols_pts + sp.monster_symbols_pts + sp.counts_pts + sp.points_pts + sp.vp_pts as total_pts
from seat_points sp;

revoke all on private.session_score_categories from public;
revoke all on private.session_score_categories from anon;
revoke all on private.session_score_categories from authenticated;

create table if not exists public.duke_trend_stats (
  duke_slug text not null,
  player_count integer not null,
  games integer not null default 0,
  score_sum numeric not null default 0,
  score_sumsq numeric not null default 0,
  score_min numeric,
  score_max numeric,
  -- Games whose inputs score at least one point: the input mix averages each
  -- game's category shares over these.
  scored_games integer not null default 0,
  resources_share_sum numeric not null default 0,
  symbols_share_sum numeric not null default 0,
  monster_symbols_share_sum numeric not null default 0,
  counts_share_sum numeric not null default 0,
  points_share_sum numeric not null default 0,
  vp_share_sum numeric not null default 0,
  resources_pts numeric not null default 0,
  symbols_pts numeric not null default 0,
  monster_symbols_pts numeric not null default 0,
  counts_pts numeric not null default 0,
  points_pts numeric not null default 0,
  vp_pts numeric not null default 0,
  total_pts numeric not null default 0,
  win_games integer not null default 0,
  win_resources_pts numeric not null default 0,
  win_symbols_pts numeric not null default 0,
  win_monster_symbols_pts numeric not null default 0,
  win_counts_pts numeric not null default 0,
  win_points_pts numeric not null default 0,
  win_vp_pts numeric not null default 0,
  win_total_pts numeric not null default 0,
  primary key (duke_slug, player_count)
);

create table if not exists public.duke_recent_stats (
  duke_slug text not null,
  -- The start of a UTC hour.
  hour timestamptz not null,
  games integer not null default 0,
  score_sum numeric not null default 0,
  primary key (duke_slug, hour)
);

create table if not exists public.global_shape_monthly (
  month date primary key,
  -- Games whose inputs score at least one point.
  games integer not null default 0,
  resources_share_sum numeric not null default 0,
  symbols_share_sum numeric not null default 0,
  monster_symbols_share_sum numeric not null default 0,
  counts_share_sum numeric not null default 0,
  points_share_sum numeric not null default 0,
  vp_share_sum numeric not null default 0
);

create or replace function private.refresh_trend_analytics()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- One read of the view feeds all three tables: the data-modifying CTEs
  -- each run once, to completion, over the materialized seats.
  with seats as materialized (
    select * from private.session_score_categories
  ),
  trend_rows as (
  insert into public.duke_trend_stats (
    duke_slug,
    player_count,
    games,
    score_sum,
    score_sumsq,
    score_min,
    score_max,
    scored_games,
    resources_share_sum,
    symbols_share_sum,
    monster_symbols_share_sum,
    counts_share_sum,
    points_share_sum,
    vp_share_sum,
    resources_pts,
    symbols_pts,
    monster_symbols_pts,
    counts_pts,
    points_pts,
    vp_pts,
    total_pts,
    win_games,
    win_resources_pts,
    win_symbols_pts,
    win_monster_symbols_pts,
    win_counts_pts,
    win_points_pts,
    win_vp_pts,
    win_total_pts
  )
  select
    sc.duke_slug,
    sc.player_count,
    count(*)::int,
    sum(sc.score),
    sum(sc.score * sc.score),
    min(sc.score),
    max(sc.score),
    (count(*) filter (where sc.total_pts > 0))::int,
    coalesce(sum(sc.resources_pts * 100 / sc.total_pts) filter (where sc.total_pts > 0), 0),
    coalesce(sum(sc.symbols_pts * 100 / sc.total_pts) filter (where sc.total_pts > 0), 0),
    coalesce(sum(sc.monster_symbols_pts * 100 / sc.total_pts) filter (where sc.total_pts > 0), 0),
    coalesce(sum(sc.counts_pts * 100 / sc.total_pts) filter (where sc.total_pts > 0), 0),
    coalesce(sum(sc.points_pts * 100 / sc.total_pts) filter (where sc.total_pts > 0), 0),
    coalesce(sum(sc.vp_pts * 100 / sc.total_pts) filter (where sc.total_pts > 0), 0),
    sum(sc.resources_pts),
    sum(sc.symbols_pts),
    sum(sc.monster_symbols_pts),
    sum(sc.counts_pts),
    sum(sc.points_pts),
    sum(sc.vp_pts),
    sum(sc.total_pts),
    (count(*) filter (where sc.is_winner))::int,
    coalesce(sum(sc.resources_pts) filter (where sc.is_winner), 0),
    coalesce(sum(sc.symbols_pts) filter (where sc.is_winner), 0),
    coalesce(sum(sc.monster_symbols_pts) filter (where sc.is_winner), 0),
    coalesce(sum(sc.counts_pts) filter (where sc.is_winner), 0),
    coalesce(sum(sc.points_pts) filter (where sc.is_winner), 0),
    coalesce(sum(sc.vp_pts) filter (where sc.is_winner), 0),
    coalesce(sum(sc.total_pts) filter (where sc.is_winner), 0)
  from seats sc
  group by sc.duke_slug, sc.player_count
  ),
  recent_rows as (
  insert into public.duke_recent_stats (
    duke_slug,
    hour,
    games,
    score_sum
  )
  select
    sc.duke_slug,
    date_trunc('hour', sc.updated_at at time zone 'utc') at time zone 'utc',
    count(*)::int,
    sum(sc.score)
  from seats sc
  where sc.updated_at >= now() - interval '8 days'
  group by sc.duke_slug, date_trunc('hour', sc.updated_at at time zone 'utc')
  )
  insert into public.global_shape_monthly (
    month,
    games,
    resources_share_sum,
    symbols_share_sum,
    monster_symbols_share_sum,
    counts_share_sum,
    points_share_sum,
    vp_share_sum
  )
  select
    date_trunc('month', sc.updated_at at time zone 'utc')::date,
    count(*)::int,
    sum(sc.resources_pts * 100 / sc.total_pts),
    sum(sc.symbols_pts * 100 / sc.total_pts),
    sum(sc.monster_symbols_pts * 100 / sc.total_pts),
    sum(sc.counts_pts * 100 / sc.total_pts),
    sum(sc.points_pts * 100 / sc.total_pts),
    sum(sc.vp_pts * 100 / sc.total_pts)
  from seats sc
  where sc.total_pts > 0
    and sc.updated_at is not null
  group by date_trunc('month', sc.updated_at at time zone 'utc')::date;
end;
$$;

-- Same as 20260422200000, plus the three new tables.
create or replace function private.rebuild_public_analytics()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.rebuild_public_analytics_base();
  truncate table
    public.duke_input_stat_profiles,
    public.global_input_stat_profiles,
    public.global_game_margin_stats,
    public.duke_trend_stats,
    public.duke_recent_stats,
    public.global_shape_monthly;
  perform private.refresh_duke_input_analytics();
  perform private.refresh_global_input_analytics();
  perform private.refresh_trend_analytics();
end;
$$;

alter table public.duke_trend_stats enable row level security;
alter table public.duke_recent_stats enable row level security;
alter table public.global_shape_monthly enable row level security;

drop policy if exists duke_trend_stats_select_authenticated on public.duke_trend_stats;
create policy duke_trend_stats_select_authenticated
on public.duke_trend_stats
for select
to authenticated
using (true);

drop policy if exists duke_recent_stats_select_authenticated on public.duke_recent_stats;
create policy duke_recent_stats_select_authenticated
on public.duke_recent_stats
for select
to authenticated
using (true);

drop policy if exists global_shape_monthly_select_authenticated on public.global_shape_monthly;
create policy global_shape_monthly_select_authenticated
on public.global_shape_monthly
for select
to authenticated
using (true);

-- Read-only for signed-in users. Supabase's default privileges grant every
-- table right to anon and authenticated, TRUNCATE included, which RLS does
-- not cover, so take them all back and grant SELECT alone.
revoke all on public.duke_trend_stats from public, anon, authenticated;
revoke all on public.duke_recent_stats from public, anon, authenticated;
revoke all on public.global_shape_monthly from public, anon, authenticated;

grant select on public.duke_trend_stats to authenticated, service_role;
grant select on public.duke_recent_stats to authenticated, service_role;
grant select on public.global_shape_monthly to authenticated, service_role;

-- The Meta Snapshot's totals: one row per duke, summed over the hours from
-- p_since on. Summed here, not in the app, because duke_recent_stats holds up
-- to (dukes x 192) rows and PostgREST returns at most max-rows (1000 by
-- default) of them. Runs as the caller, so the table's RLS still applies.
create or replace function public.duke_recent_totals(p_since timestamptz)
returns table (duke_slug text, games bigint, score_sum numeric)
language sql
stable
set search_path = ''
as $$
  select drs.duke_slug, sum(drs.games)::bigint, sum(drs.score_sum)
  from public.duke_recent_stats drs
  where drs.hour >= p_since
  group by drs.duke_slug
  order by drs.duke_slug
$$;

revoke all on function public.duke_recent_totals(timestamptz) from public, anon;
grant execute on function public.duke_recent_totals(timestamptz) to authenticated, service_role;

select private.rebuild_public_analytics();

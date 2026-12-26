-- Adds Tsoukalos the Conspirator: 1 VP per gold, 2 VP per domain, and 1 VP per
-- 2 mana and fight combined. data/cards.ts holds the same rules.
--
-- Tsoukalos is the first duke with two resource divisors, which
-- private.session_score_categories could not score: it divided every resource
-- by one divisor per duke. The view now divides per group, as
-- calculateCombinedResourceTotal (lib/scoring.ts) does. A duke with one
-- divisor gets the same points as before, so stored scores and the rollups
-- need no recount.
begin;

create temp table tmp_expected_rules (
  duke_slug text not null,
  stat_key text not null,
  multiplier integer not null,
  scoring_mode text not null
) on commit drop;

insert into tmp_expected_rules (duke_slug, stat_key, multiplier, scoring_mode)
values
  ('tsoukalos_the_conspirator', 'domainCount', 2, 'multiply'),
  ('tsoukalos_the_conspirator', 'domainPoints', 1, 'multiply'),
  ('tsoukalos_the_conspirator', 'fight', 2, 'division'),
  ('tsoukalos_the_conspirator', 'gold', 1, 'division'),
  ('tsoukalos_the_conspirator', 'magic', 2, 'division'),
  ('tsoukalos_the_conspirator', 'monsterPoints', 1, 'multiply'),
  ('tsoukalos_the_conspirator', 'vp', 1, 'multiply');

insert into private.duke_score_rules (duke_slug, stat_key, multiplier, scoring_mode)
select duke_slug, stat_key, multiplier, scoring_mode
from tmp_expected_rules
on conflict (duke_slug, stat_key) do update
set
  multiplier = excluded.multiplier,
  scoring_mode = excluded.scoring_mode;

-- Same as 20261212065854, except for how resources are divided.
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
-- Resources sharing a divisor are added together, then divided once.
resource_sums as (
  select per_divisor.id, sum(per_divisor.pts) as resources_pts
  from (
    select ri.id, floor(sum(ri.input_value) / ri.multiplier) as pts
    from rule_inputs ri
    where ri.category = 'resources'
    group by ri.id, ri.multiplier
  ) per_divisor
  group by per_divisor.id
),
seat_sums as (
  select
    ri.id,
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
    coalesce(resources.resources_pts, 0::numeric) as resources_pts,
    coalesce(sums.symbols_pts, 0::numeric) as symbols_pts,
    coalesce(sums.monster_symbols_pts, 0::numeric) as monster_symbols_pts,
    coalesce(sums.counts_pts, 0::numeric) as counts_pts,
    coalesce(sums.points_pts, 0::numeric) as points_pts,
    coalesce(sums.vp_pts, 0::numeric) as vp_pts
  from counted_seats seat
  left join seat_sums sums
    on sums.id = seat.id
  left join resource_sums resources
    on resources.id = seat.id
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

commit;

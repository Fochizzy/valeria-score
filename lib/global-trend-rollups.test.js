// Global Trends and Duke Stats must show every player's finished games, from
// the rollups 20261212065854_global_trend_rollups adds, not the viewer-only
// rows session_scores returns. The PGlite scenarios check the numbers; these
// checks read the SQL and TypeScript as text.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import test from 'node:test'

import { cards } from '../data/cards.ts'
import { getCategoryForStatKey } from './score-category-breakdown.ts'
import { createEmptyInputs } from './scoring.ts'
import { CATEGORY_COLUMN } from './trend-rollups.ts'

const migrationsDir = path.join(process.cwd(), 'supabase', 'migrations')

function read(...parts) {
  return fs.readFileSync(path.join(process.cwd(), ...parts), 'utf8').replace(/\r\n/g, '\n')
}

function migrationNames() {
  return fs.readdirSync(migrationsDir).filter((name) => name.endsWith('.sql')).sort()
}

// Found by name, not version: applying a migration to production renames the
// file to the version production records.
function findMigration(suffix) {
  const matches = migrationNames().filter((name) => /^\d+_/.test(name) && name.endsWith(suffix))
  assert.equal(matches.length, 1, `expected one migration ending in ${suffix}`)
  return matches[0]
}

const MIGRATION = findMigration('_global_trend_rollups.sql')
const SQL = read('supabase', 'migrations', MIGRATION)
const TABLES = ['duke_trend_stats', 'duke_recent_stats', 'global_shape_monthly']
const CODE = SQL.replace(/--.*$/gm, '')

function latestDefinition(fn) {
  const header = new RegExp(`create\\s+or\\s+replace\\s+function\\s+${fn.replace('.', '\\.')}\\s*\\(`, 'i')
  const files = migrationNames().filter((name) => header.test(read('supabase', 'migrations', name)))
  assert.ok(files.length > 0, `no migration defines ${fn}`)
  const file = files[files.length - 1]
  const sql = read('supabase', 'migrations', file)
  const start = sql.search(header)
  return { file, body: sql.slice(start, sql.indexOf('\n$$;', start)) }
}

function tableColumns(table) {
  const start = SQL.indexOf(`create table if not exists public.${table} (`)
  assert.ok(start >= 0, `${table} is created`)
  const body = SQL.slice(start, SQL.indexOf('\n);', start))
  return new Set([...body.matchAll(/^\s+([a-z_]+)\s+(?:text|integer|numeric|date|timestamptz)\b/gm)].map((match) => match[1]))
}

test('the trend migration replays after the stored-placement migration it reads from', () => {
  assert.ok(MIGRATION > findMigration('_analytics_use_stored_placement.sql'))
  assert.match(SQL, /join private\.session_score_outcomes outcome\s+on outcome\.id = ss\.id/)
  assert.match(SQL, /outcome\.is_winner,\s+outcome\.player_count/)
})

test('the rebuild empties and refills the trend tables along with the others', () => {
  const { file, body } = latestDefinition('private.rebuild_public_analytics')
  assert.equal(file, MIGRATION)
  const truncate = body.slice(body.indexOf('truncate table'), body.indexOf(';', body.indexOf('truncate table')))
  for (const table of ['duke_input_stat_profiles', 'global_input_stat_profiles', 'global_game_margin_stats', ...TABLES]) {
    assert.match(truncate, new RegExp(`public\\.${table}\\b`), `truncates ${table}`)
  }
  const calls = [...body.matchAll(/perform (private\.[a-z_]+)\(\)/g)].map((match) => match[1])
  assert.deepEqual(calls, [
    'private.rebuild_public_analytics_base',
    'private.refresh_duke_input_analytics',
    'private.refresh_global_input_analytics',
    'private.refresh_trend_analytics',
  ])
  assert.ok(body.indexOf('truncate table') < body.indexOf('perform private.refresh_duke_input_analytics'))
  assert.match(SQL.trimEnd(), /select private\.rebuild_public_analytics\(\);$/, 'the migration fills the tables once')
})

test('seats count as in the other rollups', () => {
  const counted = SQL.slice(SQL.indexOf('counted_seats as ('), SQL.indexOf('rule_inputs as ('))
  for (const condition of [
    /coalesce\(ss\.game_locked, false\)/,
    /coalesce\(ss\.included_in_stats, false\)/,
    /ss\.duke_slug is not null/,
    /btrim\(ss\.duke_slug\) <> ''/,
    /ss\.duke_slug <> 'no-duke-selected'/,
    /\(ss\.owner_user_id is not null or ss\.guest_profile_id is not null\)/,
  ]) {
    assert.match(counted, condition)
  }
})

test("the server files each input under the app's analytics category", () => {
  const values = SQL.slice(SQL.indexOf('with stat_categories (stat_key, category) as ('), SQL.indexOf('counted_seats as ('))
  const pairs = Object.fromEntries([...values.matchAll(/\('([A-Za-z]+)', '([A-Za-z]+)'\)/g)].map((match) => [match[1], match[2]]))
  const statKeys = Object.keys(createEmptyInputs())
  assert.deepEqual(Object.keys(pairs).sort(), [...statKeys].sort())
  for (const key of statKeys) assert.equal(pairs[key], getCategoryForStatKey(key), key)
  for (const category of new Set(Object.values(pairs))) {
    if (category === 'resources') continue
    assert.match(SQL, new RegExp(`coalesce\\(sum\\(ri\\.input_value \\* ri\\.multiplier\\) filter \\(where ri\\.category = '${category}'\\), 0\\) as ${CATEGORY_COLUMN[category]}_pts`), category)
  }
})

test('the aggregates keep their zero-point guards and wins filters', () => {
  const refresh = latestDefinition('private.refresh_trend_analytics').body
  assert.equal(latestDefinition('private.refresh_trend_analytics').file, MIGRATION)
  const trend = refresh.slice(refresh.indexOf('insert into public.duke_trend_stats'), refresh.indexOf('insert into public.duke_recent_stats'))
  const recent = refresh.slice(refresh.indexOf('insert into public.duke_recent_stats'), refresh.indexOf('insert into public.global_shape_monthly'))
  const monthly = refresh.slice(refresh.indexOf('insert into public.global_shape_monthly'))
  // A division by a seat that scored nothing would abort the finish that triggered the rebuild.
  for (const column of Object.values(CATEGORY_COLUMN)) {
    assert.match(trend, new RegExp(`coalesce\\(sum\\(sc\\.${column}_pts \\* 100 / sc\\.total_pts\\) filter \\(where sc\\.total_pts > 0\\), 0\\)`), `${column} share`)
    assert.match(trend, new RegExp(`coalesce\\(sum\\(sc\\.${column}_pts\\) filter \\(where sc\\.is_winner\\), 0\\)`), `win ${column} points`)
    assert.match(monthly, new RegExp(`sum\\(sc\\.${column}_pts \\* 100 / sc\\.total_pts\\)`), `monthly ${column} share`)
  }
  assert.match(trend, /\(count\(\*\) filter \(where sc\.total_pts > 0\)\)::int/, 'scored_games')
  assert.match(trend, /\(count\(\*\) filter \(where sc\.is_winner\)\)::int/, 'win_games')
  assert.match(trend, /coalesce\(sum\(sc\.total_pts\) filter \(where sc\.is_winner\), 0\)/, 'win_total_pts')
  assert.match(trend, /sum\(sc\.score\),\s+sum\(sc\.score \* sc\.score\),\s+min\(sc\.score\),\s+max\(sc\.score\)/, 'volatility uses the recorded score')
  assert.match(recent, /count\(\*\)::int,\s+sum\(sc\.score\)/)
  assert.match(monthly, /where sc\.total_pts > 0\s+and sc\.updated_at is not null/)
  assert.match(SQL, /sp\.resources_pts \+ sp\.symbols_pts \+ sp\.monster_symbols_pts \+ sp\.counts_pts \+ sp\.points_pts \+ sp\.vp_pts as total_pts/)
})

test('hours and months come from when the seat was finished, in UTC whatever the session time zone', () => {
  // finish_game stamps every seat's updated_at; created_at is when the seat was added.
  const counted = SQL.slice(SQL.indexOf('counted_seats as ('), SQL.indexOf('rule_inputs as ('))
  assert.match(counted, /\bss\.updated_at,/)
  assert.doesNotMatch(CODE, /created_at/)
  const refresh = latestDefinition('private.refresh_trend_analytics').body
  assert.equal(refresh.split("date_trunc('hour', sc.updated_at at time zone 'utc')").length - 1, 2)
  assert.match(refresh, /date_trunc\('hour', sc\.updated_at at time zone 'utc'\) at time zone 'utc',/)
  assert.equal(refresh.split("date_trunc('month', sc.updated_at at time zone 'utc')::date").length - 1, 2)
  assert.doesNotMatch(refresh, /date_trunc\('(?:hour|month)', sc\.updated_at\)|sc\.updated_at::date/)
})

test('the refresh reads the seat view once', () => {
  const refresh = latestDefinition('private.refresh_trend_analytics').body
  assert.equal(refresh.split('private.session_score_categories').length - 1, 1)
  assert.match(refresh, /with seats as materialized \(\s+select \* from private\.session_score_categories\s+\)/)
})

test('an odd input counts as 0 instead of failing the finish', () => {
  const inputs = CODE.slice(CODE.indexOf('rule_inputs as ('), CODE.indexOf('seat_sums as ('))
  // \s would also match Unicode spaces, which btrim and ::numeric reject.
  assert.doesNotMatch(inputs, /\\s|\\d/)
  assert.match(inputs, /when jsonb_typeof\(seat\.inputs -> rules\.stat_key\) = 'number'\s+and length\(seat\.inputs ->> rules\.stat_key\) <= 15/)
  assert.ok(inputs.includes("~ '^[ \\t\\r\\n]*-?[0-9]{1,9}(\\.[0-9]{1,6})?[ \\t\\r\\n]*$'"), 'string inputs: ASCII spaces and capped digits only')
  assert.ok(inputs.includes("then btrim(seat.inputs ->> rules.stat_key, E' \\t\\r\\n')::numeric"))
  assert.match(inputs, /else 0::numeric/)
  // The app stores whole numbers, but numbers saved as JSON strings still count.
  assert.match(inputs, /when jsonb_typeof\(seat\.inputs -> rules\.stat_key\) = 'string'\s+and \(seat\.inputs ->> rules\.stat_key\) ~/)
})

test("the server's duke rules match the app's cards", () => {
  // Each sync migration replaces the full rule set of the dukes it lists, so a
  // duke's rules are the ones the last such migration (in replay order) wrote.
  const latest = new Map()
  for (const name of migrationNames()) {
    const sql = read('supabase', 'migrations', name)
    const start = sql.indexOf('insert into tmp_expected_rules')
    if (start < 0) continue
    const values = sql.slice(start, sql.indexOf(';', start))
    const byDuke = new Map()
    for (const [, duke, stat, multiplier, mode] of values.matchAll(/\('([a-z_]+)', '([A-Za-z]+)', (\d+), '(division|multiply)'\)/g)) {
      if (!byDuke.has(duke)) byDuke.set(duke, {})
      byDuke.get(duke)[stat] = `${multiplier}:${mode}`
    }
    byDuke.forEach((rules, duke) => latest.set(duke, rules))
  }
  const fromCards = new Map(
    cards.map((card) => [
      card.slug,
      Object.fromEntries(
        Object.entries(card.multipliers)
          .filter(([, multiplier]) => multiplier > 0)
          .map(([stat, multiplier]) => [stat, `${multiplier}:${['gold', 'magic', 'fight'].includes(stat) ? 'division' : 'multiply'}`])
      ),
    ])
  )
  assert.deepEqual([...latest.keys()].sort(), [...fromCards.keys()].sort(), 'every card has rules and every rule has a card')
  for (const [slug, rules] of fromCards) {
    assert.deepEqual(latest.get(slug), rules, `${slug}: data/cards.ts changed without a duke_score_rules sync migration`)
  }
})

test('resources score once on their combined total, divided like the app does', () => {
  // getResourceModifier: the first positive multiplier among gold, fight, magic.
  assert.match(
    SQL,
    /coalesce\(\s*max\(ri\.multiplier\) filter \(where ri\.stat_key = 'gold'\),\s*max\(ri\.multiplier\) filter \(where ri\.stat_key = 'fight'\),\s*max\(ri\.multiplier\) filter \(where ri\.stat_key = 'magic'\)\s*\) as resource_divisor/
  )
  assert.match(SQL, /where rules\.multiplier > 0/)
  assert.match(SQL, /coalesce\(sum\(ri\.input_value\) filter \(where ri\.category = 'resources'\), 0\) as resource_input_total/)
  assert.match(SQL, /then floor\(sums\.resource_input_total \/ sums\.resource_divisor\)/)
  assert.match(SQL, /greatest\(\s*case[\s\S]*?end,\s*0::numeric\s*\) as input_value/)
})

test('every column the app reads exists in the tables', () => {
  const trend = tableColumns('duke_trend_stats')
  const shape = tableColumns('global_shape_monthly')
  const recent = tableColumns('duke_recent_stats')
  for (const column of ['duke_slug', 'player_count', 'games', 'score_sum', 'score_sumsq', 'score_min', 'score_max', 'scored_games', 'total_pts', 'win_games', 'win_total_pts']) {
    assert.ok(trend.has(column), `duke_trend_stats.${column}`)
  }
  for (const column of Object.values(CATEGORY_COLUMN)) {
    for (const name of [`${column}_share_sum`, `${column}_pts`, `win_${column}_pts`]) assert.ok(trend.has(name), `duke_trend_stats.${name}`)
    assert.ok(shape.has(`${column}_share_sum`), `global_shape_monthly.${column}_share_sum`)
  }
  assert.ok(shape.has('month') && shape.has('games'))
  assert.deepEqual([...recent].sort(), ['duke_slug', 'games', 'hour', 'score_sum'])
  // The meta snapshot reads 7 days back from the hour; the table keeps 8.
  assert.match(SQL, /where sc\.updated_at >= now\(\) - interval '8 days'/)
})

test('signed-in users can only read the trend tables, and the view stays private', () => {
  for (const table of TABLES) {
    assert.match(SQL, new RegExp(`alter table public\\.${table} enable row level security;`))
    assert.match(SQL, new RegExp(`create policy ${table}_select_authenticated\\s+on public\\.${table}\\s+for select\\s+to authenticated\\s+using \\(true\\);`))
    assert.match(SQL, new RegExp(`revoke all on public\\.${table} from public, anon, authenticated;`))
    assert.match(SQL, new RegExp(`grant select on public\\.${table} to authenticated, service_role;`))
    assert.doesNotMatch(SQL, new RegExp(`grant (?!select on)[a-z ,]+ on public\\.${table}\\b`))
    assert.doesNotMatch(SQL, new RegExp(`grant [^;]* on public\\.${table} to [^;]*\\b(?:anon|public)\\b`), `${table}: no grant to anon`)
  }
  for (const role of ['public', 'anon', 'authenticated']) {
    assert.match(SQL, new RegExp(`revoke all on private\\.session_score_categories from ${role};`))
  }
})

test('the meta snapshot totals run as the caller and only signed-in users may call them', () => {
  const { body } = latestDefinition('public.duke_recent_totals')
  assert.doesNotMatch(body, /security definer/i)
  assert.match(body, /from public\.duke_recent_stats drs\s+where drs\.hour >= p_since\s+group by drs\.duke_slug/)
  assert.match(SQL, /revoke all on function public\.duke_recent_totals\(timestamptz\) from public, anon;/)
  assert.match(SQL, /grant execute on function public\.duke_recent_totals\(timestamptz\) to authenticated, service_role;/)
})

test('Global Trends and Duke Stats read the rollups, never session_scores', () => {
  const strip = (file) => read('lib', file).replace(/\/\/.*$/gm, '')
  for (const file of ['global-trends-fetch.ts', 'duke-trend-rows-fetch.ts', 'duke-extras-fetch.ts', 'duke-category-stats-fetch.ts']) {
    assert.doesNotMatch(strip(file), /session_scores/, `${file} reads session_scores`)
  }
  const trends = strip('global-trends-fetch.ts')
  // One row per duke, summed in the database: the hourly rows can pass
  // PostgREST's row cap.
  assert.match(trends, /\.rpc\('duke_recent_totals', \{ p_since: cutoffIso \}\)/)
  assert.doesNotMatch(trends, /\.from\('duke_recent_stats'\)/)
  assert.match(trends, /\.from\('global_shape_monthly'\)\s+\.select\('\*'\)/)
  assert.match(trends, /\.from\('duke_global_stats'\)/)
  // The Tier List still loads when the trend tables are missing.
  assert.match(trends, /isMissingFunctionError\(error, 'duke_recent_totals'\)\) return null/)
  assert.match(trends, /isMissingTableError\(error, 'global_shape_monthly'\)\) return null/)
  // Every duke_trend_stats column feeds a card, so the read takes them all.
  assert.match(strip('duke-trend-rows-fetch.ts'), /\.from\('duke_trend_stats'\)\.select\('\*'\)/)
  assert.match(strip('duke-extras-fetch.ts'), /buildDukeExtrasFromRollups\(await loadDukeTrendRows\(\), filter\)/)
  assert.match(strip('duke-category-stats-fetch.ts'), /buildDukeCategoryStatsFromRollups\(await loadDukeTrendRows\(\), slug, filter\)/)
})

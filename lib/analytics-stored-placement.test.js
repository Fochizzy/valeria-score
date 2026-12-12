// The analytics rollups and the stats screens must read the result the finish
// stored (placement / is_winner, tiebreak included) instead of ranking each
// game again by score. These checks read the SQL and TypeScript as text.
const fs = require('fs')
const path = require('path')
const process = require('node:process')
const test = require('node:test')
const assert = require('node:assert/strict')

const migrationsDir = path.join(process.cwd(), 'supabase', 'migrations')

function read(...parts) {
  return fs.readFileSync(path.join(process.cwd(), ...parts), 'utf8').replace(/\r\n/g, '\n')
}

function migrationNames() {
  return fs
    .readdirSync(migrationsDir)
    .filter((name) => name.endsWith('.sql'))
    .sort()
}

// Found by name, not version: applying a migration to production renames the
// file to the version production records.
function findMigration(suffix) {
  const matches = migrationNames().filter((name) => /^\d+_/.test(name) && name.endsWith(suffix))
  assert.equal(matches.length, 1, `expected one migration ending in ${suffix}`)
  return matches[0]
}

const MIGRATION = findMigration('_analytics_use_stored_placement.sql')

// The body of the last migration (in replay order) that defines fn.
function latestDefinition(fn) {
  const header = new RegExp(
    `create\\s+or\\s+replace\\s+function\\s+${fn.replace('.', '\\.')}\\s*\\(`,
    'i'
  )
  const files = migrationNames().filter((name) => header.test(read('supabase', 'migrations', name)))
  assert.ok(files.length > 0, `no migration defines ${fn}`)
  const file = files[files.length - 1]
  const sql = read('supabase', 'migrations', file)
  const start = sql.search(header)
  const end = sql.indexOf('\n$$;', start)
  return { file, body: sql.slice(start, end) }
}

const OUTCOME_JOIN = /join private\.session_score_outcomes outcome\s+on outcome\.id = ss\.id/g
// Any rank-style window, and any window over one game's rows: the only
// per-game ranking allowed is the one inside the outcomes view.
const ANY_RANK = /\b(?:dense_)?rank\s*\(\s*\)\s*over\b/i
const PER_GAME_WINDOW = /\bover\s*\(\s*partition\s+by\s+ss\.session_id\b/i

test('each analytics function is last defined by the stored-placement migration', () => {
  for (const fn of [
    'private.rebuild_public_analytics_base',
    'private.refresh_duke_input_analytics',
    'private.refresh_global_input_analytics',
  ]) {
    assert.equal(latestDefinition(fn).file, MIGRATION, fn)
  }
})

test('rebuild_public_analytics_base reads every placement and winner from the outcomes view', () => {
  const { body } = latestDefinition('private.rebuild_public_analytics_base')
  assert.doesNotMatch(body, ANY_RANK)
  assert.doesNotMatch(body, PER_GAME_WINDOW)
  assert.equal(body.match(OUTCOME_JOIN)?.length, 5)
  assert.equal(body.match(/outcome\.placement,\s+outcome\.is_winner,\s+outcome\.player_count,/g)?.length, 5)
})

test('the winner input profiles read is_winner from the outcomes view and rank nothing themselves', () => {
  const duke = latestDefinition('private.refresh_duke_input_analytics').body
  assert.doesNotMatch(duke, ANY_RANK)
  assert.doesNotMatch(duke, PER_GAME_WINDOW)
  assert.equal(duke.match(OUTCOME_JOIN)?.length, 1)
  assert.match(duke, /outcome\.is_winner,/)

  const global = latestDefinition('private.refresh_global_input_analytics').body
  const marginStart = global.indexOf('insert into public.global_game_margin_stats')
  assert.ok(marginStart > 0, 'the margin insert is still there')
  // Only the margin CTE may rank: it reads the top two scores, which a
  // tiebreak does not change.
  assert.doesNotMatch(global.slice(0, marginStart), ANY_RANK)
  assert.doesNotMatch(global.slice(0, marginStart), PER_GAME_WINDOW)
  assert.equal(global.match(OUTCOME_JOIN)?.length, 1)
  assert.match(global, /outcome\.is_winner,/)
})

test('the input profiles count values outside the numeric parser limits as zero', () => {
  const guardedCast = /when stat_entry\.value is not null\s+and \(stat_entry\.value #>> '\{\}'\) ~ '([^']+)'\s+then \(stat_entry\.value #>> '\{\}'\)::numeric\s+else 0::numeric/
  const boundedInput = String.raw`^-?[0-9]{1,6}(\.[0-9]{1,6})?$`

  for (const fn of ['private.refresh_duke_input_analytics', 'private.refresh_global_input_analytics']) {
    assert.equal(latestDefinition(fn).body.match(guardedCast)?.[1], boundedInput, fn)
  }
})

test('both input profiles treat non-object legacy score inputs as empty objects', () => {
  const objectInputs = /case\s+when jsonb_typeof\(ss\.inputs\) = 'object' then ss\.inputs\s+else '\{\}'::jsonb\s+end as inputs/

  for (const fn of ['private.refresh_duke_input_analytics', 'private.refresh_global_input_analytics']) {
    assert.match(latestDefinition(fn).body, objectInputs, fn)
  }
})

test('the global refresh keeps the zero-share guard from 20261210081048', () => {
  const { body } = latestDefinition('private.refresh_global_input_analytics')
  for (const column of ['points_share', 'global_points_share']) {
    assert.match(
      body,
      new RegExp(
        `coalesce\\(\\s*round\\(\\s*\\(gsa\\.total_points_generated / nullif\\(gst\\.total_points_generated, 0\\)\\) \\* 100::numeric,\\s*2\\s*\\),\\s*0\\s*\\) as ${column},`
      ),
      column
    )
  }
})

test('the outcomes view prefers the stored result and counts every locked seat once per game', () => {
  const sql = read('supabase', 'migrations', MIGRATION)
  const viewStart = sql.indexOf('create or replace view private.session_score_outcomes')
  const viewEnd = sql.indexOf('from locked_scores ls;')
  assert.ok(viewStart >= 0 && viewEnd > viewStart, 'the view and its closing line are both there')
  const view = sql.slice(viewStart, viewEnd)
  // The outer select ends with player_count: nothing (no WHERE) after it.
  assert.match(
    sql.slice(viewStart, viewEnd + 'from locked_scores ls;'.length),
    /over \(partition by ls\.session_id\)\n  \)::int as player_count\nfrom locked_scores ls;$/
  )
  assert.match(view, /ss\.placement as stored_placement/)
  assert.match(view, /ss\.is_winner as stored_is_winner/)
  assert.match(view, /where coalesce\(ss\.game_locked, false\)\n\)/, 'seats are every locked row, with no stats filter')
  assert.match(view, /\n    count\(\*\) over \(partition by ss\.session_id\)::int as seat_count\n/, 'seat_count counts every locked row')
  assert.match(
    view,
    /rank\(\) over \(\n      partition by ss\.session_id\n      order by coalesce\(ss\.score_total, 0\) desc, ss\.updated_at asc nulls last, ss\.id asc\n    \)::int as score_rank/,
    'the fallback rank is per game, in the old rollup order'
  )
  assert.match(view, /coalesce\(ls\.stored_placement, ls\.score_rank\)::int as placement/)
  assert.match(view, /coalesce\(\s*ls\.stored_is_winner,\s*coalesce\(ls\.stored_placement, ls\.score_rank\) = 1\s*\) as is_winner/)
  assert.match(
    view,
    /greatest\(\s*ls\.seat_count,\s*max\(coalesce\(ls\.stored_placement, ls\.score_rank\)\) over \(partition by ls\.session_id\)\s*\)::int as player_count/,
    'player_count is one value per game'
  )
  for (const role of ['public', 'anon', 'authenticated']) {
    assert.match(sql, new RegExp(`revoke all on private\\.session_score_outcomes from ${role};`))
  }
  assert.match(sql.trimEnd(), /select private\.rebuild_public_analytics\(\);$/, 'existing games are recounted')
})

function selects(source) {
  return [...source.matchAll(/\.select\(\s*'([^']*)'/g)].map((match) => match[1])
}

function withoutComments(source) {
  return source.replace(/\/\/.*$/gm, '')
}

test('the stats loaders read the stored result instead of re-ranking', () => {
  for (const file of ['player-category-fetch.ts', 'player-extras-fetch.ts']) {
    const source = withoutComments(read('lib', file))
    assert.match(source, /from '\.\/session-outcome\.ts'/, file)
    assert.doesNotMatch(source, /sessionMax|Date\.parse|\.sort\(|\.toSorted\(/, `${file} still ranks scores itself`)
  }

  // The first select is the player's (or duke's) own rows, the ones whose
  // stored result decides the stat; it must fetch that result.
  const loaders = {
    'player-category-fetch.ts': /resolveIsWinner\(row, /,
    'player-extras-fetch.ts': /resolvePlacement\(myRow, sessionRows\)/,
  }
  for (const [file, call] of Object.entries(loaders)) {
    const source = read('lib', file)
    const [ownRows] = selects(source)
    assert.match(ownRows, /\bplacement\b/, `${file}: own-row select has placement`)
    assert.match(ownRows, /\bis_winner\b/, `${file}: own-row select has is_winner`)
    assert.match(source, call, file)
  }

  // player-extras ranks from both selects (same row type), so both need it.
  const extras = selects(read('lib', 'player-extras-fetch.ts'))
  assert.equal(extras.filter((columns) => /\bplacement\b.*\bis_winner\b/.test(columns)).length, 2)

  // Table size for the player-count filter is counted like the server view.
  const extrasSource = withoutComments(read('lib', 'player-extras-fetch.ts'))
  assert.match(extrasSource, /matchesPlayerCountFilter\(/)
  assert.match(extrasSource, /tableSize\(sessionRows\)/, 'player-extras counts seats with tableSize')

  // The duke points card reads the global rollup, where the server applies
  // the stored result and table size (see global-trend-rollups.test.js).
  const dukeCategory = withoutComments(read('lib', 'duke-category-stats-fetch.ts'))
  assert.match(dukeCategory, /loadDukeTrendRows\(\)/)
  assert.doesNotMatch(dukeCategory, /session_scores/)

  // player-category fetches the other seats only for rows with no stored result.
  assert.match(read('lib', 'player-category-fetch.ts'), /\.filter\(\(row\) => !hasStoredOutcome\(row\)\)/)
})

test('the stats loaders count only stat-counting seats, like the server rollups', () => {
  for (const file of ['player-category-fetch.ts', 'player-extras-fetch.ts']) {
    const source = read('lib', file)
    // The own-row query filters on it ...
    const ownQuery = source.slice(source.indexOf('.from('), source.indexOf('if (', source.indexOf('.from(')))
    assert.match(ownQuery, /\.eq\('included_in_stats', true\)/, `${file}: own rows are stat-counting only`)
  }
  // ... and head-to-head keys peers with playerKeyForRow, which skips seats
  // out of stats, so player-extras' peer rows must carry the flag.
  const extras = read('lib', 'player-extras-fetch.ts')
  assert.match(selects(extras)[1], /\bincluded_in_stats\b/, 'player-extras peer select has included_in_stats')
  assert.match(extras, /const peerKey = playerKeyForRow\(peer\)/)
  for (const file of ['player-category-fetch.ts', 'duke-category-stats-fetch.ts', 'player-extras-fetch.ts']) {
    assert.doesNotMatch(read('lib', file), /`(?:guest|user):\$\{/, `${file} builds player keys inline`)
  }
})

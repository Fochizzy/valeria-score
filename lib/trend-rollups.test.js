import assert from 'node:assert/strict'
import test from 'node:test'

import {
  buildDukeCategoryStatsFromRollups,
  buildDukeExtrasFromRollups,
  buildMetaSnapshotFromDukeTotals,
  buildMetaSnapshotFromRecentRows,
  buildShapeOverTimeFromMonthlyRows,
  CATEGORY_COLUMN,
  isMissingFunctionError,
  isMissingTableError,
  metaSnapshotCutoff,
} from './trend-rollups.ts'
import { CATEGORY_KEYS } from './score-category-breakdown.ts'

// A duke_trend_stats row for a set of scores and per-game category points, as
// the server would compute it (shares are each game's percentage of its total).
function trendRow(duke_slug, player_count, games) {
  const row = { duke_slug, player_count, games: games.length, score_sum: 0, score_sumsq: 0, scored_games: 0, total_pts: 0, win_games: 0, win_total_pts: 0 }
  for (const key of CATEGORY_KEYS) {
    const column = CATEGORY_COLUMN[key]
    row[`${column}_share_sum`] = 0
    row[`${column}_pts`] = 0
    row[`win_${column}_pts`] = 0
  }
  for (const game of games) {
    row.score_sum += game.score
    row.score_sumsq += game.score * game.score
    row.score_min = row.score_min === undefined ? game.score : Math.min(row.score_min, game.score)
    row.score_max = row.score_max === undefined ? game.score : Math.max(row.score_max, game.score)
    const total = Object.values(game.points ?? {}).reduce((sum, value) => sum + value, 0)
    if (total > 0) row.scored_games += 1
    row.total_pts += total
    if (game.win) {
      row.win_games += 1
      row.win_total_pts += total
    }
    for (const [key, value] of Object.entries(game.points ?? {})) {
      const column = CATEGORY_COLUMN[key]
      row[`${column}_pts`] += value
      if (total > 0) row[`${column}_share_sum`] += (value / total) * 100
      if (game.win) row[`win_${column}_pts`] += value
    }
  }
  return row
}

test('volatility is the sample standard deviation across the selected table sizes', () => {
  const rows = [
    trendRow('a', 2, [{ score: 50 }, { score: 70 }]),
    trendRow('a', 4, [{ score: 60 }]),
  ]
  const [entry] = buildDukeExtrasFromRollups(rows, 'all').volatility
  assert.equal(entry.games, 3)
  assert.equal(entry.mean, 60)
  assert.ok(Math.abs(entry.stddev - 10) < 1e-9)
  assert.equal(entry.min, 50)
  assert.equal(entry.max, 70)
  assert.ok(Math.abs(entry.volatilityIndex - 10 / 60) < 1e-9)

  const twoPlayer = buildDukeExtrasFromRollups(rows, '2').volatility[0]
  assert.equal(twoPlayer.games, 2)
  assert.ok(Math.abs(twoPlayer.stddev - Math.sqrt(200)) < 1e-9)
  const fourPlus = buildDukeExtrasFromRollups(rows, '4plus').volatility[0]
  assert.deepEqual([fourPlus.games, fourPlus.stddev, fourPlus.min, fourPlus.max], [1, 0, 60, 60])
  // 4P+ takes 5-player tables too.
  const withFive = [...rows, trendRow('a', 5, [{ score: 80 }])]
  assert.equal(buildDukeExtrasFromRollups(withFive, '4plus').volatility[0].games, 2)
  assert.deepEqual(buildDukeExtrasFromRollups(rows, '3'), { inputMix: [], volatility: [], totalGames: 0 })
})

test('input mix averages per-game shares over games that scored a point', () => {
  const rows = [
    trendRow('a', 3, [
      { score: 10, points: { symbols: 10 } },          // 100% symbols
      { score: 10, points: { points: 4 } },            // 100% points on cards
      { score: 0, points: {} },                        // scored nothing: no shares
    ]),
  ]
  const { inputMix, volatility, totalGames } = buildDukeExtrasFromRollups(rows)
  assert.equal(totalGames, 3)
  assert.equal(volatility[0].games, 3)
  assert.equal(inputMix[0].games, 2)
  assert.equal(inputMix[0].shares.symbols, 50)
  assert.equal(inputMix[0].shares.points, 50)
  assert.equal(inputMix[0].shares.resources, 0)
})

test('dukes sort by games, then by name', () => {
  const rows = [
    trendRow('b', 2, [{ score: 1, points: { vp: 1 } }]),
    trendRow('c', 2, [{ score: 1, points: { vp: 1 } }, { score: 2, points: { vp: 2 } }]),
    trendRow('a', 2, [{ score: 1, points: { vp: 1 } }]),
  ]
  const { inputMix, volatility } = buildDukeExtrasFromRollups(rows)
  assert.deepEqual(inputMix.map((entry) => entry.duke_slug), ['c', 'a', 'b'])
  assert.deepEqual(volatility.map((entry) => entry.duke_slug), ['c', 'a', 'b'])
})

test('numeric columns may arrive as strings', () => {
  // Share sums are fractional, so a parseInt-style read would lose the fraction.
  const row = trendRow('a', 2, [{ score: 50, points: { vp: 5, symbols: 2 } }, { score: 70, points: { vp: 7 } }])
  assert.ok(!Number.isInteger(row.vp_share_sum))
  const asStrings = Object.fromEntries(Object.entries(row).map(([key, value]) => [key, typeof value === 'number' ? String(value) : value]))
  assert.deepEqual(buildDukeExtrasFromRollups([asStrings]), buildDukeExtrasFromRollups([row]))
})

test('duke category stats add points for all games and for wins', () => {
  const rows = [
    trendRow('a', 2, [
      { score: 20, points: { resources: 3, vp: 7 }, win: true },
      { score: 5, points: { counts: 5 } },
    ]),
    trendRow('a', 5, [{ score: 9, points: { symbols: 9 }, win: true }]),
    trendRow('b', 2, [{ score: 99, points: { vp: 99 }, win: true }]),
  ]
  const all = buildDukeCategoryStatsFromRollups(rows, 'a', 'all')
  assert.equal(all.totalGames, 3)
  assert.equal(all.totalWins, 2)
  assert.deepEqual(all.allGames, { resources: 3, symbols: 9, monsterSymbols: 0, counts: 5, points: 0, vp: 7, total: 24 })
  assert.deepEqual(all.winsOnly, { resources: 3, symbols: 9, monsterSymbols: 0, counts: 0, points: 0, vp: 7, total: 19 })

  const two = buildDukeCategoryStatsFromRollups(rows, 'a', '2')
  assert.deepEqual([two.totalGames, two.totalWins, two.allGames.total, two.winsOnly.total], [2, 1, 15, 10])
  const none = buildDukeCategoryStatsFromRollups(rows, 'zzz', 'all')
  assert.deepEqual([none.totalGames, none.totalWins, none.allGames.total], [0, 0, 0])
})

test('the meta snapshot adds up the hours of the last seven days', () => {
  const now = '2026-04-27T09:20:00Z'
  // From the start of the hour that holds now − 7 × 24h.
  assert.equal(metaSnapshotCutoff(7, Date.parse(now)), '2026-04-20T09:00:00.000Z')
  assert.equal(metaSnapshotCutoff(1, Date.parse(now)), '2026-04-26T09:00:00.000Z')
  const rows = [
    { duke_slug: 'a', hour: '2026-04-20T09:00:00+00:00', games: 2, score_sum: 110 },
    { duke_slug: 'a', hour: '2026-04-25T13:00:00+00:00', games: 1, score_sum: 70 },
    { duke_slug: 'b', hour: '2026-04-27T09:00:00+00:00', games: 2, score_sum: 190 },
    { duke_slug: 'c', hour: '2026-04-20T08:00:00+00:00', games: 9, score_sum: 9000 }, // the hour before the window
  ]
  const snap = buildMetaSnapshotFromRecentRows(rows, { windowDays: 7, nowIso: now })
  assert.equal(snap.windowDays, 7)
  assert.equal(snap.totalGames, 5)
  assert.equal(snap.uniqueDukes, 2)
  assert.deepEqual(snap.topPlayed, { duke_slug: 'a', games: 3 })
  assert.deepEqual(snap.topScoring, { duke_slug: 'b', avg_score: 95, games: 2 })
})

test('the meta snapshot needs two games for top scoring and breaks ties by name', () => {
  const now = '2026-04-27T00:00:00Z'
  const hour = '2026-04-26T12:00:00Z'
  const oneEach = [
    { duke_slug: 'b', hour, games: 1, score_sum: 500 },
    { duke_slug: 'a', hour, games: 1, score_sum: 10 },
  ]
  const snap = buildMetaSnapshotFromRecentRows(oneEach, { nowIso: now })
  assert.deepEqual(snap.topPlayed, { duke_slug: 'a', games: 1 })
  assert.equal(snap.topScoring, null)

  const tiedAverage = [
    { duke_slug: 'c', hour, games: 2, score_sum: 100 },
    { duke_slug: 'a', hour, games: 4, score_sum: 200 },
    { duke_slug: 'b', hour, games: 3, score_sum: 150 },
  ]
  assert.deepEqual(buildMetaSnapshotFromRecentRows(tiedAverage, { nowIso: now }).topScoring, { duke_slug: 'a', avg_score: 50, games: 4 })

  const empty = buildMetaSnapshotFromRecentRows([], { nowIso: now })
  assert.deepEqual([empty.totalGames, empty.uniqueDukes, empty.topPlayed, empty.topScoring], [0, 0, null, null])
})

test('the meta snapshot reads the per-duke totals the database sums', () => {
  // duke_recent_totals sends bigint sums as strings and numeric as strings.
  const totals = [
    { duke_slug: 'a', games: '3', score_sum: '180' },
    { duke_slug: 'b', games: '2', score_sum: '190' },
    { duke_slug: '', games: '4', score_sum: '400' },
    { duke_slug: 'c', games: '0', score_sum: '0' },
  ]
  assert.deepEqual(buildMetaSnapshotFromDukeTotals(totals, { windowDays: 7 }), {
    windowDays: 7,
    totalGames: 5,
    uniqueDukes: 2,
    topPlayed: { duke_slug: 'a', games: 3 },
    topScoring: { duke_slug: 'b', avg_score: 95, games: 2 },
  })
})

test("the window and month labels do not depend on the phone's time zone", () => {
  const original = process.env.TZ
  const now = Date.parse('2026-04-27T23:30:00Z')
  const months = [{ month: '2026-04-01', games: 1, vp_share_sum: 100 }]
  const results = []
  try {
    for (const zone of ['UTC', 'Pacific/Kiritimati', 'Pacific/Pago_Pago']) {
      process.env.TZ = zone
      results.push([zone, new Date(now).getTimezoneOffset(), metaSnapshotCutoff(7, now), buildShapeOverTimeFromMonthlyRows(months)[0].monthLabel])
    }
  } finally {
    if (original === undefined) delete process.env.TZ
    else process.env.TZ = original
  }
  assert.equal(new Set(results.map((result) => result[1])).size, 3, 'the zones took effect')
  for (const [zone, , cutoff, label] of results) {
    assert.equal(cutoff, '2026-04-20T23:00:00.000Z', zone)
    assert.equal(label, 'Apr 2026', zone)
  }
})

test('a missing trend table is recognised, other errors are not', () => {
  assert.equal(isMissingTableError({ code: 'PGRST205', message: "Could not find the table 'public.duke_recent_stats' in the schema cache" }, 'duke_recent_stats'), true)
  assert.equal(isMissingTableError({ code: '42P01', message: 'relation "public.global_shape_monthly" does not exist' }, 'global_shape_monthly'), true)
  assert.equal(isMissingTableError({ message: 'relation "public.global_shape_monthly" does not exist' }, 'global_shape_monthly'), true)
  assert.equal(isMissingTableError({ code: '57014', message: 'canceling statement due to statement timeout' }, 'duke_recent_stats'), false)
  assert.equal(isMissingTableError({ message: 'Failed to fetch' }, 'duke_recent_stats'), false)
  assert.equal(isMissingTableError(null, 'duke_recent_stats'), false)
})

test('a missing trend function is recognised, other errors are not', () => {
  assert.equal(isMissingFunctionError({ code: 'PGRST202', message: 'Could not find the function public.duke_recent_totals(p_since) in the schema cache' }, 'duke_recent_totals'), true)
  assert.equal(isMissingFunctionError({ code: '42883', message: 'function public.duke_recent_totals(timestamp with time zone) does not exist' }, 'duke_recent_totals'), true)
  assert.equal(isMissingFunctionError({ message: 'Could not find the function public.duke_recent_totals(p_since) in the schema cache' }, 'duke_recent_totals'), true)
  assert.equal(isMissingFunctionError({ code: '57014', message: 'canceling statement due to statement timeout' }, 'duke_recent_totals'), false)
  assert.equal(isMissingFunctionError({ message: 'Failed to fetch' }, 'duke_recent_totals'), false)
  assert.equal(isMissingFunctionError(null, 'duke_recent_totals'), false)
})

test('game shape averages the stored share sums per month, in month order', () => {
  const months = buildShapeOverTimeFromMonthlyRows([
    { month: '2026-04-01', games: 1, symbols_share_sum: 100, resources_share_sum: 0, monster_symbols_share_sum: 0, counts_share_sum: 0, points_share_sum: 0, vp_share_sum: 0 },
    { month: '2026-03-01', games: 2, symbols_share_sum: '100', points_share_sum: '100', resources_share_sum: 0, monster_symbols_share_sum: 0, counts_share_sum: 0, vp_share_sum: 0 },
    { month: '2026-02-01', games: 0, symbols_share_sum: 0 },
  ])
  assert.deepEqual(months.map((entry) => [entry.monthIso, entry.monthLabel, entry.games]), [
    ['2026-03-01', 'Mar 2026', 2],
    ['2026-04-01', 'Apr 2026', 1],
  ])
  assert.equal(months[0].shares.symbols, 50)
  assert.equal(months[0].shares.points, 50)
  assert.equal(months[1].shares.symbols, 100)
})

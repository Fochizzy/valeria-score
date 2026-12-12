// Turns the global trend rollups (supabase/migrations/*_global_trend_rollups.sql)
// into the shapes the Global Trends and Duke Stats cards render.
//
// The server stores sums, counts, mins and maxes per duke and table size, so a
// player-count chip is applied here by adding up the rows it selects, without
// a server-side bucket per chip.
import type { DukeInputMixEntry } from './duke-input-mix.ts'
import type { DukeVolatilityEntry } from './duke-volatility.ts'
import type { MetaSnapshot, ShapeMonthEntry } from './global-trends.ts'
import { matchesPlayerCountFilter, type PlayerCountFilter } from './player-count-filter.ts'
import {
  CATEGORY_KEYS,
  createEmptyCategoryBreakdown,
  type CategoryBreakdown,
  type CategoryKey,
  type PlayerCategoryStats,
} from './score-category-breakdown.ts'

// Column prefix of each category in the rollup tables.
export const CATEGORY_COLUMN: Record<CategoryKey, string> = {
  resources: 'resources',
  symbols: 'symbols',
  monsterSymbols: 'monster_symbols',
  counts: 'counts',
  points: 'points',
  vp: 'vp',
}

// Rows as PostgREST returns them: numeric columns may arrive as numbers or
// strings, so every value goes through toNumber.
export type RollupRow = Record<string, unknown>

function toNumber(value: unknown): number {
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

function toSlug(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function emptyShares(): Record<CategoryKey, number> {
  return { resources: 0, symbols: 0, monsterSymbols: 0, counts: 0, points: 0, vp: 0 }
}

type DukeTotals = {
  games: number
  scoreSum: number
  scoreSumSq: number
  scoreMin: number | null
  scoreMax: number | null
  scoredGames: number
  shareSums: Record<CategoryKey, number>
  points: CategoryBreakdown
  winGames: number
  winPoints: CategoryBreakdown
}

function emptyTotals(): DukeTotals {
  return {
    games: 0,
    scoreSum: 0,
    scoreSumSq: 0,
    scoreMin: null,
    scoreMax: null,
    scoredGames: 0,
    shareSums: emptyShares(),
    points: createEmptyCategoryBreakdown(),
    winGames: 0,
    winPoints: createEmptyCategoryBreakdown(),
  }
}

function addRow(totals: DukeTotals, row: RollupRow) {
  const games = toNumber(row.games)
  if (games <= 0) return
  totals.games += games
  totals.scoreSum += toNumber(row.score_sum)
  totals.scoreSumSq += toNumber(row.score_sumsq)
  const min = toNumber(row.score_min)
  const max = toNumber(row.score_max)
  totals.scoreMin = totals.scoreMin === null ? min : Math.min(totals.scoreMin, min)
  totals.scoreMax = totals.scoreMax === null ? max : Math.max(totals.scoreMax, max)
  totals.scoredGames += toNumber(row.scored_games)
  totals.winGames += toNumber(row.win_games)
  for (const key of CATEGORY_KEYS) {
    const column = CATEGORY_COLUMN[key]
    totals.shareSums[key] += toNumber(row[`${column}_share_sum`])
    totals.points[key] += toNumber(row[`${column}_pts`])
    totals.winPoints[key] += toNumber(row[`win_${column}_pts`])
  }
  totals.points.total += toNumber(row.total_pts)
  totals.winPoints.total += toNumber(row.win_total_pts)
}

// Adds up duke_trend_stats rows per duke, keeping the table sizes the filter selects.
function totalsByDuke(rows: RollupRow[], filter: PlayerCountFilter): Map<string, DukeTotals> {
  const byDuke = new Map<string, DukeTotals>()
  for (const row of rows) {
    const slug = toSlug(row.duke_slug)
    if (!slug) continue
    if (!matchesPlayerCountFilter(toNumber(row.player_count), filter)) continue
    let totals = byDuke.get(slug)
    if (!totals) {
      totals = emptyTotals()
      byDuke.set(slug, totals)
    }
    addRow(totals, row)
  }
  return byDuke
}

function byGamesThenSlug(a: { games: number; duke_slug: string }, b: { games: number; duke_slug: string }) {
  return b.games - a.games || a.duke_slug.localeCompare(b.duke_slug)
}

export type DukeTrendExtras = {
  inputMix: DukeInputMixEntry[]
  volatility: DukeVolatilityEntry[]
  totalGames: number
}

export function buildDukeExtrasFromRollups(
  rows: RollupRow[],
  filter: PlayerCountFilter = 'all'
): DukeTrendExtras {
  const inputMix: DukeInputMixEntry[] = []
  const volatility: DukeVolatilityEntry[] = []
  let totalGames = 0

  totalsByDuke(rows, filter).forEach((totals, duke_slug) => {
    if (totals.games <= 0) return
    totalGames += totals.games

    // Average of each game's category shares, over games that scored a point.
    if (totals.scoredGames > 0) {
      const shares = emptyShares()
      for (const key of CATEGORY_KEYS) shares[key] = totals.shareSums[key] / totals.scoredGames
      inputMix.push({ duke_slug, games: totals.scoredGames, shares })
    }

    // Sample standard deviation from the sums: (Σx² − (Σx)²/n) / (n − 1).
    const games = totals.games
    const mean = totals.scoreSum / games
    const variance =
      games > 1 ? Math.max(0, (totals.scoreSumSq - (totals.scoreSum * totals.scoreSum) / games) / (games - 1)) : 0
    const stddev = Math.sqrt(variance)
    volatility.push({
      duke_slug,
      games,
      mean,
      stddev,
      min: totals.scoreMin ?? 0,
      max: totals.scoreMax ?? 0,
      volatilityIndex: mean > 0 ? Math.min(1, stddev / mean) : 0,
    })
  })

  inputMix.sort(byGamesThenSlug)
  volatility.sort(byGamesThenSlug)
  return { inputMix, volatility, totalGames }
}

export function buildDukeCategoryStatsFromRollups(
  rows: RollupRow[],
  dukeSlug: string,
  filter: PlayerCountFilter = 'all'
): PlayerCategoryStats {
  const totals = totalsByDuke(rows, filter).get(dukeSlug.trim()) ?? emptyTotals()
  return {
    allGames: totals.points,
    winsOnly: totals.winPoints,
    totalGames: totals.games,
    totalWins: totals.winGames,
  }
}

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

// The meta snapshot adds up duke_recent_stats hours from the one holding
// now − windowDays × 24h, so it covers the last windowDays days to the hour.
export function metaSnapshotCutoff(windowDays: number, nowMs: number): string {
  const start = nowMs - Math.max(1, windowDays) * DAY_MS
  return new Date(Math.floor(start / HOUR_MS) * HOUR_MS).toISOString()
}

// From duke_recent_totals: games and score sum per duke, already limited to
// the window. Rows for the same duke are added together.
export function buildMetaSnapshotFromDukeTotals(
  rows: RollupRow[],
  options: { windowDays?: number } = {}
): MetaSnapshot {
  const windowDays = options.windowDays ?? 7
  const byDuke = new Map<string, { games: number; scoreSum: number }>()
  let totalGames = 0
  for (const row of rows) {
    const slug = toSlug(row.duke_slug)
    const games = toNumber(row.games)
    if (!slug || games <= 0) continue
    const bucket = byDuke.get(slug) ?? { games: 0, scoreSum: 0 }
    bucket.games += games
    bucket.scoreSum += toNumber(row.score_sum)
    byDuke.set(slug, bucket)
    totalGames += games
  }

  let topPlayed: MetaSnapshot['topPlayed'] = null
  let topScoring: MetaSnapshot['topScoring'] = null
  // Visit dukes alphabetically so ties go to the same duke on every device.
  for (const slug of Array.from(byDuke.keys()).sort()) {
    const bucket = byDuke.get(slug)!
    if (!topPlayed || bucket.games > topPlayed.games) {
      topPlayed = { duke_slug: slug, games: bucket.games }
    }
    const avg = bucket.scoreSum / bucket.games
    if (bucket.games >= 2 && (!topScoring || avg > topScoring.avg_score)) {
      topScoring = { duke_slug: slug, avg_score: avg, games: bucket.games }
    }
  }

  return { windowDays, totalGames, uniqueDukes: byDuke.size, topPlayed, topScoring }
}

// From hourly duke_recent_stats rows: keeps the hours inside the window.
export function buildMetaSnapshotFromRecentRows(
  rows: RollupRow[],
  options: { windowDays?: number; nowIso?: string } = {}
): MetaSnapshot {
  const windowDays = options.windowDays ?? 7
  const nowMs = options.nowIso ? Date.parse(options.nowIso) : Date.now()
  const cutoffMs = Date.parse(metaSnapshotCutoff(windowDays, nowMs))
  const inWindow = rows.filter((row) => {
    const hourMs = typeof row.hour === 'string' ? Date.parse(row.hour) : NaN
    return Number.isFinite(hourMs) && hourMs >= cutoffMs
  })
  return buildMetaSnapshotFromDukeTotals(inWindow, { windowDays })
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export function buildShapeOverTimeFromMonthlyRows(rows: RollupRow[]): ShapeMonthEntry[] {
  const entries: ShapeMonthEntry[] = []
  for (const row of rows) {
    const monthIso = typeof row.month === 'string' ? row.month.slice(0, 10) : ''
    const games = toNumber(row.games)
    const date = new Date(`${monthIso}T00:00:00Z`)
    if (!monthIso || games <= 0 || !Number.isFinite(date.getTime())) continue
    const shares = emptyShares()
    for (const key of CATEGORY_KEYS) {
      shares[key] = toNumber(row[`${CATEGORY_COLUMN[key]}_share_sum`]) / games
    }
    entries.push({
      monthIso,
      monthLabel: `${MONTH_NAMES[date.getUTCMonth()]} ${date.getUTCFullYear()}`,
      games,
      shares,
    })
  }
  return entries.sort((a, b) => a.monthIso.localeCompare(b.monthIso))
}

// PostgREST's answer when a table is not in the database yet (an app build
// that reached phones before its migration): PGRST205, or Postgres 42P01.
export function isMissingTableError(error: unknown, table: string): boolean {
  if (!error || typeof error !== 'object') return false
  const { code, message } = error as { code?: unknown; message?: unknown }
  if (code === 'PGRST205' || code === '42P01') return true
  const text = typeof message === 'string' ? message.toLowerCase() : ''
  return text.includes(table) && (text.includes('does not exist') || text.includes('could not find') || text.includes('schema cache'))
}

// The same for a database function: PGRST202, or Postgres 42883.
export function isMissingFunctionError(error: unknown, fn: string): boolean {
  if (!error || typeof error !== 'object') return false
  const { code, message } = error as { code?: unknown; message?: unknown }
  if (code === 'PGRST202' || code === '42883') return true
  const text = typeof message === 'string' ? message.toLowerCase() : ''
  return text.includes(fn) && (text.includes('does not exist') || text.includes('could not find') || text.includes('schema cache'))
}

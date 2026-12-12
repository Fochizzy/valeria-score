import {
  buildTierList,
  type MetaSnapshot,
  type ShapeMonthEntry,
  type TierEntry,
} from './global-trends.ts'
import { supabase } from './supabase.ts'
import {
  buildMetaSnapshotFromDukeTotals,
  buildShapeOverTimeFromMonthlyRows,
  isMissingFunctionError,
  isMissingTableError,
  metaSnapshotCutoff,
  type RollupRow,
} from './trend-rollups.ts'

type RawDukeStatsRow = {
  duke_slug: string | null
  games_played: number | null
  win_percentage: number | null
  avg_score: number | null
}

const META_WINDOW_DAYS = 7

// Every figure on Global Trends comes from the global rollups, which the
// analytics rebuild fills from all players' finished games. session_scores
// itself only shows the viewer's own games, so it is not read here.
//
// The trend tables come from 20261210150000_global_trend_rollups. If this
// build reaches a database without them, their cards are left out (null)
// and the Tier List, which needs only duke_global_stats, still loads.
//
// The Meta Snapshot asks the database for one row per duke, summed over the
// window. Reading the hourly rows instead would hit PostgREST's row cap once
// a week holds more than 1000 duke-hours, and silently undercount.
async function loadDukeRecentTotals(cutoffIso: string): Promise<RollupRow[] | null> {
  const { data, error } = await supabase.rpc('duke_recent_totals', { p_since: cutoffIso })

  if (error) {
    if (isMissingFunctionError(error, 'duke_recent_totals')) return null
    throw error
  }
  return (data ?? []) as RollupRow[]
}

async function loadShapeMonthlyRows(): Promise<RollupRow[] | null> {
  const { data, error } = await supabase
    .from('global_shape_monthly')
    .select('*')
    .order('month', { ascending: true })

  if (error) {
    if (isMissingTableError(error, 'global_shape_monthly')) return null
    throw error
  }
  return (data ?? []) as RollupRow[]
}

async function loadGlobalDukeStatsRows(): Promise<RawDukeStatsRow[]> {
  const { data, error } = await supabase
    .from('duke_global_stats')
    .select('duke_slug, games_played, win_percentage, avg_score')

  if (error) throw error
  return (data ?? []) as RawDukeStatsRow[]
}

export type GlobalTrendsBundle = {
  // null when the trend tables are not in the database yet.
  meta: MetaSnapshot | null
  tierList: TierEntry[]
  shapeOverTime: ShapeMonthEntry[] | null
}

export async function loadGlobalTrendsBundle(): Promise<GlobalTrendsBundle> {
  const nowIso = new Date().toISOString()
  const [recentTotals, shapeRows, dukeRows] = await Promise.all([
    loadDukeRecentTotals(metaSnapshotCutoff(META_WINDOW_DAYS, Date.parse(nowIso))),
    loadShapeMonthlyRows(),
    loadGlobalDukeStatsRows(),
  ])

  const meta = recentTotals
    ? buildMetaSnapshotFromDukeTotals(recentTotals, { windowDays: META_WINDOW_DAYS })
    : null

  const tierList = buildTierList(
    dukeRows.map((row) => ({
      duke_slug: row.duke_slug ?? '',
      games_played: Number(row.games_played ?? 0),
      win_percentage: Number(row.win_percentage ?? 0),
      avg_score: Number(row.avg_score ?? 0),
    }))
  )

  const shapeOverTime = shapeRows ? buildShapeOverTimeFromMonthlyRows(shapeRows) : null

  return { meta, tierList, shapeOverTime }
}

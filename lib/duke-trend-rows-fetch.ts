import { supabase } from './supabase.ts'
import type { RollupRow } from './trend-rollups.ts'

// duke_trend_stats is small (one row per duke and table size) and the same for
// every viewer. Duke Stats reads it for the input mix, volatility and the
// selected duke's points, and again on each player-count chip tap; the chips
// only change how the rows are added up, so a read is reused for a short while.
const REUSE_MS = 30_000

let lastRead: { at: number; rows: Promise<RollupRow[]> } | null = null

export function loadDukeTrendRows(nowMs: number = Date.now()): Promise<RollupRow[]> {
  if (lastRead && nowMs - lastRead.at < REUSE_MS) return lastRead.rows

  const rows = (async () => {
    const { data, error } = await supabase.from('duke_trend_stats').select('*')
    if (error) throw error
    return (data ?? []) as RollupRow[]
  })()
  const read = { at: nowMs, rows }
  lastRead = read
  // A failed read is not reused: the next call asks again.
  rows.catch(() => {
    if (lastRead === read) lastRead = null
  })
  return rows
}

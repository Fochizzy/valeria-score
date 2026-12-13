import { loadDukeTrendRows } from './duke-trend-rows-fetch.ts'
import type { PlayerCountFilter } from './player-count-filter.ts'
import { buildDukeExtrasFromRollups, type DukeTrendExtras } from './trend-rollups.ts'

export type DukeExtras = DukeTrendExtras

// Input mix and volatility across every player's finished games, from the
// duke_trend_stats rollup (one row per duke and table size). session_scores
// itself only shows the viewer's own games, so it is not read here.
export async function loadDukeExtras(
  filter: PlayerCountFilter = 'all'
): Promise<DukeExtras> {
  return buildDukeExtrasFromRollups(await loadDukeTrendRows(), filter)
}

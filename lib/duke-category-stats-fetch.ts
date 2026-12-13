import { loadDukeTrendRows } from './duke-trend-rows-fetch.ts'
import type { PlayerCountFilter } from './player-count-filter.ts'
import type { PlayerCategoryStats } from './score-category-breakdown.ts'
import { buildDukeCategoryStatsFromRollups } from './trend-rollups.ts'

// Where a duke's points come from, across every player's finished games, from
// the duke_trend_stats rollup. Winners there are the stored results, the
// host's tiebreak included, and table size counts every seat in the game.
export async function loadDukeCategoryStats(
  dukeSlug: string,
  filter: PlayerCountFilter = 'all'
): Promise<PlayerCategoryStats> {
  const slug = dukeSlug.trim()
  if (!slug) return buildDukeCategoryStatsFromRollups([], '', filter)
  return buildDukeCategoryStatsFromRollups(await loadDukeTrendRows(), slug, filter)
}

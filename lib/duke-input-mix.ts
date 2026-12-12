import type { CategoryKey } from './score-category-breakdown.ts'

// One duke's average category shares; built from the global rollups by
// buildDukeExtrasFromRollups in trend-rollups.ts.
export type DukeInputMixEntry = {
  duke_slug: string
  games: number
  shares: Record<CategoryKey, number>  // 0-100, summed = 100 (when total > 0)
}

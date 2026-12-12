import type { CategoryKey } from './score-category-breakdown.ts'

// ---------- Meta snapshot ----------

export type MetaSnapshot = {
  windowDays: number
  totalGames: number
  uniqueDukes: number
  topPlayed: { duke_slug: string; games: number } | null
  topScoring: { duke_slug: string; avg_score: number; games: number } | null
}

// ---------- Tier list ----------

export type TierListInputRow = {
  duke_slug: string
  games_played: number
  win_percentage: number
  avg_score: number
}

export type TierBucket = 'S' | 'A' | 'B' | 'C' | 'Unranked'

export type TierEntry = {
  duke_slug: string
  tier: TierBucket
  games_played: number
  win_percentage: number
  avg_score: number
}

export type TierListOptions = {
  // Below this sample, dukes go to "Unranked".
  minGames?: number
  // Win % thresholds (lower bound inclusive).
  thresholds?: { S: number; A: number; B: number }
}

const DEFAULT_TIER_OPTIONS: Required<TierListOptions> = {
  minGames: 5,
  thresholds: { S: 50, A: 35, B: 20 },
}

export function buildTierList(
  rows: TierListInputRow[],
  options: TierListOptions = {}
): TierEntry[] {
  const opts = { ...DEFAULT_TIER_OPTIONS, ...options }
  const thresholds = { ...DEFAULT_TIER_OPTIONS.thresholds, ...(options.thresholds ?? {}) }

  const tierOrder: Record<TierBucket, number> = {
    S: 0,
    A: 1,
    B: 2,
    C: 3,
    Unranked: 4,
  }

  return rows
    .filter((row) => typeof row.duke_slug === 'string' && row.duke_slug.length > 0)
    .map((row) => {
      const games = Number(row.games_played ?? 0)
      const winPct = Number(row.win_percentage ?? 0)
      const avgScore = Number(row.avg_score ?? 0)

      let tier: TierBucket
      if (games < opts.minGames) tier = 'Unranked'
      else if (winPct >= thresholds.S) tier = 'S'
      else if (winPct >= thresholds.A) tier = 'A'
      else if (winPct >= thresholds.B) tier = 'B'
      else tier = 'C'

      return {
        duke_slug: row.duke_slug,
        tier,
        games_played: games,
        win_percentage: winPct,
        avg_score: avgScore,
      }
    })
    .sort((a, b) => {
      const tierDelta = tierOrder[a.tier] - tierOrder[b.tier]
      if (tierDelta !== 0) return tierDelta
      if (b.win_percentage !== a.win_percentage)
        return b.win_percentage - a.win_percentage
      return b.avg_score - a.avg_score
    })
}

// ---------- Average game shape over time (monthly) ----------

export type ShapeMonthEntry = {
  monthIso: string                    // '2026-04-01'
  monthLabel: string                  // 'Apr 2026'
  games: number
  shares: Record<CategoryKey, number> // 0-100
}

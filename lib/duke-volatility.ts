export type DukeVolatilityEntry = {
  duke_slug: string
  games: number
  mean: number
  stddev: number
  min: number
  max: number
  // 0 = "rock-steady", 1 = "very swingy"; computed as stddev / mean clipped to [0,1].
  volatilityIndex: number
}

export type VolatilityLabel = 'Steady' | 'Moderate' | 'Swingy'

export function classifyVolatility(stddev: number, mean: number): VolatilityLabel {
  if (mean <= 0) return 'Steady'
  const cv = stddev / mean
  if (cv < 0.2) return 'Steady'
  if (cv < 0.4) return 'Moderate'
  return 'Swingy'
}

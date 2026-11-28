import type { PlayerAggregate } from './player-stats-aggregates.ts'

export type PlayerStatsTimeWindow = 'all' | '30d'

export function buildPlayerStatsCutoff(
  timeWindow: PlayerStatsTimeWindow,
  nowMs = Date.now()
) {
  if (timeWindow !== '30d') {
    return null
  }

  return new Date(nowMs - 30 * 24 * 60 * 60 * 1000).toISOString()
}

export function resolveNextSelectedPlayerKey(
  players: Pick<PlayerAggregate, 'player_key'>[],
  selectedPlayerKey: string | null
) {
  if (!selectedPlayerKey || players.length === 0) {
    return null
  }

  if (players.some((player) => player.player_key === selectedPlayerKey)) {
    return selectedPlayerKey
  }

  return null
}

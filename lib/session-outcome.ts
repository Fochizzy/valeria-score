// Who placed where in a finished game.
//
// finish_game and finish_game_with_tiebreak store every seat's placement and
// is_winner, including the order the host picks in the tiebreak dialog.
// Victory, the recap and the server's analytics (private.session_score_outcomes)
// all read those stored values, so the stats screens must too, or a
// tie-broken game shows a different winner on each screen.
//
// Ranking by score is only a fallback for rows finished before results were
// stored. It uses the same order as the server's fallback: score high to
// low, then the earlier save (compared to the millisecond; the server sees
// microseconds), rows without a save time last, then row id.

export type SessionOutcomeRow = {
  id: string
  score_total: number | null
  updated_at?: string | null
  placement?: number | null
  is_winner?: boolean | null
}

function savedAt(value: string | null | undefined): number | null {
  const time = value ? Date.parse(value) : NaN
  return Number.isFinite(time) ? time : null
}

export function compareByScoreRank(a: SessionOutcomeRow, b: SessionOutcomeRow): number {
  const scoreA = Number(a.score_total ?? 0)
  const scoreB = Number(b.score_total ?? 0)
  if (scoreA !== scoreB) return scoreB - scoreA
  const timeA = savedAt(a.updated_at)
  const timeB = savedAt(b.updated_at)
  if (timeA !== timeB) {
    if (timeA === null) return 1
    if (timeB === null) return -1
    return timeA - timeB
  }
  if (a.id === b.id) return 0
  return a.id < b.id ? -1 : 1
}

function storedPlacement(row: SessionOutcomeRow): number | null {
  if (row.placement === null || row.placement === undefined) return null
  const placement = Number(row.placement)
  return Number.isInteger(placement) && placement > 0 ? placement : null
}

export function hasStoredOutcome(row: SessionOutcomeRow): boolean {
  return typeof row.is_winner === 'boolean' || storedPlacement(row) !== null
}

// sessionRows: the finished rows of the row's game. Only read when the row
// has no stored placement; the row itself is added if it is missing.
export function resolvePlacement(
  row: SessionOutcomeRow,
  sessionRows: readonly SessionOutcomeRow[]
): number | null {
  const stored = storedPlacement(row)
  if (stored !== null) return stored
  const rows = sessionRows.some((other) => other.id === row.id)
    ? [...sessionRows]
    : [row, ...sessionRows]
  rows.sort(compareByScoreRank)
  return rows.findIndex((other) => other.id === row.id) + 1
}

// How many players a finished game had, for the player-count filters: every
// locked seat, including seats left by players who used "Delete My
// Involvement" or deleted their account, and never fewer than the highest
// stored placement (a seat deleted after the finish leaves a gap). The same
// count as player_count in private.session_score_outcomes. sessionRows: every
// locked row of the game, not only the stat-counting ones.
export function tableSize(sessionRows: readonly SessionOutcomeRow[]): number {
  let highestPlacement = 0
  for (const row of sessionRows) {
    highestPlacement = Math.max(highestPlacement, storedPlacement(row) ?? 0)
  }
  const seats = new Set(sessionRows.map((row) => row.id)).size
  return Math.max(seats, highestPlacement)
}

export function resolveIsWinner(
  row: SessionOutcomeRow,
  sessionRows: readonly SessionOutcomeRow[]
): boolean {
  if (typeof row.is_winner === 'boolean') return row.is_winner
  return resolvePlacement(row, sessionRows) === 1
}

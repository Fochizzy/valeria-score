import { GameFinishedError, isUniqueViolation } from './postgres-errors.ts'

// The write steps of a committed score save, injected so the decision logic
// can be tested without Supabase. lib/scores.ts supplies the real queries.
type UnlockedScoreWriteDeps<Row> = {
  /**
   * Updates the row only while it is unlocked. Resolves null when nothing was
   * updated: the row is locked, gone, or not editable by this user.
   */
  updateUnlockedRow: (rowId: string) => Promise<Row | null>
  isRowLocked: (rowId: string) => Promise<boolean>
}

export type ScoreCommitDeps<Row> = UnlockedScoreWriteDeps<Row> & {
  /** The seat's existing row id, or null on a player's first save. */
  findExistingId: () => Promise<string | null>
  insertRow: () => Promise<Row>
}

export const SCORE_NOT_SAVED_MESSAGE =
  'Your score could not be saved. Reload the game and try again.'

export async function updateUnlockedScoreRowOrThrow<Row>(
  rowId: string,
  deps: UnlockedScoreWriteDeps<Row>
): Promise<Row> {
  const updated = await deps.updateUnlockedRow(rowId)

  if (updated) {
    return updated
  }

  // A save that lands just after the host finished must not reopen the row,
  // so the update is filtered to unlocked rows and comes back empty. Tell the
  // player the game is finished rather than reporting a generic failure.
  if (await deps.isRowLocked(rowId)) {
    throw new GameFinishedError()
  }

  throw new Error(SCORE_NOT_SAVED_MESSAGE)
}

/**
 * Saves a committed score into the seat's row: update when the row exists,
 * insert on a first save. Two first saves can race (a double tap, or a retry
 * after a dropped response). The unique seat index lets only one insert
 * through; the other gets a unique violation, re-reads the row the winner
 * created and updates it.
 */
export async function commitScoreRow<Row>(deps: ScoreCommitDeps<Row>): Promise<Row> {
  const existingId = await deps.findExistingId()

  if (existingId) {
    return updateUnlockedScoreRowOrThrow(existingId, deps)
  }

  try {
    return await deps.insertRow()
  } catch (error) {
    if (!isUniqueViolation(error)) {
      throw error
    }

    const racedId = await deps.findExistingId()

    if (!racedId) {
      throw error
    }

    return updateUnlockedScoreRowOrThrow(racedId, deps)
  }
}

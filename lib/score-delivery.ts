import { isGameFinishedWriteError } from './postgres-errors.ts'
import { SCORE_NOT_SAVED_MESSAGE } from './score-commit.ts'
import { resolveEditedAt, type OutboxEntry, type OutboxSendResult } from './score-outbox.ts'
import { areScoreInputsEqual } from './score-screen-state.ts'
import type { ScoreInputs } from './scoring.ts'

/** What the server holds for a seat. */
export type ServerSeat = {
  dukeSlug: string | null
  inputs: ScoreInputs
  totalScore: number | null
  updatedAt: string | null
  draftUpdatedAt: string | null
  locked: boolean
}

export type ScoreDeliveryDeps = {
  loadSeat: (entry: OutboxEntry) => Promise<ServerSeat | null>
  /** False only when the server confirmed the game is gone. */
  sessionExists: (sessionId: string) => Promise<boolean>
  /**
   * Commits the score with updated_at = editedAt. Must refuse, with
   * SCORE_NOT_SAVED_MESSAGE, to replace a row whose updated_at is later.
   */
  write: (
    entry: OutboxEntry,
    options: { editedAt: string; keepDraft: boolean }
  ) => Promise<void>
}

const FOREIGN_KEY_VIOLATION = '23503'

function time(value: string | null | undefined) {
  const parsed = Date.parse(value ?? '')
  return Number.isFinite(parsed) ? parsed : Number.NEGATIVE_INFINITY
}

function readCode(error: unknown) {
  const code = (error as { code?: unknown } | null)?.code
  return typeof code === 'string' ? code : ''
}

/** Bad data, a broken rule or no permission: the same request fails again. */
function isPermanentRejection(error: unknown) {
  return /^(22|23|42)[0-9A-Z]{3}$/.test(readCode(error))
}

/**
 * Answers from the seat as the server has it, or null when the score still
 * has to be written. Handles the answer to an earlier send getting lost: the
 * score is already there, so it counts as saved.
 */
function settleFromSeat(entry: OutboxEntry, seat: ServerSeat | null): OutboxSendResult | null {
  if (!seat) return null

  const isSameScore =
    seat.dukeSlug === entry.dukeSlug &&
    seat.totalScore === entry.totalScore &&
    areScoreInputsEqual(seat.inputs, entry.inputs)

  if (isSameScore && (seat.locked || time(seat.updatedAt) >= time(entry.editedAt))) {
    return { type: 'saved', updatedAt: seat.updatedAt ?? entry.editedAt }
  }
  if (seat.locked) return { type: 'blocked', reason: 'finished' }
  if (seat.dukeSlug && time(seat.updatedAt) > time(entry.editedAt)) {
    return { type: 'blocked', reason: 'newer_saved' }
  }
  return null
}

/**
 * Sends one kept score. Safe to repeat. Throws when a retry may help, so the
 * outbox keeps the score and tries again.
 */
export async function deliverScore(
  entry: OutboxEntry,
  deps: ScoreDeliveryDeps
): Promise<OutboxSendResult> {
  const seat = await deps.loadSeat(entry)
  const settled = settleFromSeat(entry, seat)
  if (settled) return settled

  // A seat nobody has scored yet carries the server's clock. That is not an
  // edit, so it must not beat a phone whose clock is behind.
  const editedAt = resolveEditedAt(time(entry.editedAt), seat?.updatedAt)

  try {
    await deps.write(entry, {
      editedAt,
      keepDraft: time(seat?.draftUpdatedAt) > time(entry.editedAt),
    })
    return { type: 'saved', updatedAt: editedAt }
  } catch (error) {
    if (isGameFinishedWriteError(error)) {
      // It may be this very score that was locked.
      const locked = settleFromSeat(entry, await deps.loadSeat(entry))
      return locked ?? { type: 'blocked', reason: 'finished' }
    }

    const message = (error as { message?: string } | null)?.message ?? ''
    const isRefused = message === SCORE_NOT_SAVED_MESSAGE
    if (!isRefused && !isPermanentRejection(error)) throw error

    if (
      readCode(error) === FOREIGN_KEY_VIOLATION ||
      !(await deps.sessionExists(entry.sessionId))
    ) {
      return { type: 'blocked', reason: 'session_gone' }
    }

    // Someone else saved this seat between the check and the write.
    const raced = isRefused ? settleFromSeat(entry, await deps.loadSeat(entry)) : null
    return raced ?? { type: 'blocked', reason: 'rejected', message }
  }
}

export function describeOutboxEntry(entry: OutboxEntry) {
  const who = entry.seat.guestMode
    ? entry.seat.guestName
    : entry.seat.addedUserId
      ? entry.seat.addedPlayerName
      : null
  const score = `${who ? `${who}'s score` : 'Your score'} (${entry.totalScore})`

  switch (entry.blocked) {
    case null:
      return {
        title: 'Saved on this phone',
        body: `${score} will send when you're back online.`,
        retryLabel: 'Send now',
        discardLabel: null,
      }
    case 'finished':
      return {
        title: 'Game already finished',
        body: `${score} did not reach the table before the host finished. Ask the host to reopen the game, then try again.`,
        retryLabel: 'Try again',
        discardLabel: 'Discard',
      }
    case 'session_gone':
      return {
        title: 'Game was deleted',
        body: `${score} has no game to go to.`,
        retryLabel: null,
        discardLabel: 'Discard',
      }
    case 'newer_saved':
      return {
        title: 'Newer score at the table',
        body: `${score} was not sent, because a later score was saved from another device.`,
        retryLabel: 'Use this one',
        discardLabel: 'Keep the newer one',
      }
    case 'rejected':
      return {
        title: 'Score not accepted',
        body: `${score} is still on this phone. ${entry.blockedMessage ?? ''}`.trim(),
        retryLabel: 'Try again',
        discardLabel: 'Discard',
      }
  }
}

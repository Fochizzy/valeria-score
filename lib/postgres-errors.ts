// Classifies errors that come back from Supabase writes. PostgREST passes the
// Postgres SQLSTATE through as `code`.

// unique_violation: a second row for the same seat, or a join code another
// table already uses.
export const UNIQUE_VIOLATION_SQLSTATE = '23505'

// Raised by the session_scores write guard and add_player_to_session_verified
// (supabase/migrations/20261210075246, 20261210075335, 20261212062752) when a
// write would change a finished game.
export const GAME_FINISHED_SQLSTATE = 'VSFIN'

const GAME_FINISHED_MESSAGE = /this game is finished/i

/** Thrown by the app itself when a save finds its row already locked. */
export class GameFinishedError extends Error {
  readonly code = GAME_FINISHED_SQLSTATE

  constructor(
    message = 'This game is finished. Ask the host to reopen it before changing scores.'
  ) {
    super(message)
    this.name = 'GameFinishedError'
  }
}

function readCode(error: unknown) {
  if (!error || typeof error !== 'object') return ''
  const code = (error as { code?: unknown }).code
  return typeof code === 'string' ? code : ''
}

function readMessage(error: unknown) {
  if (typeof error === 'string') return error
  if (!error || typeof error !== 'object') return ''
  const message = (error as { message?: unknown }).message
  return typeof message === 'string' ? message : ''
}

export function isUniqueViolation(error: unknown) {
  return readCode(error) === UNIQUE_VIOLATION_SQLSTATE
}

export function isGameFinishedWriteError(error: unknown) {
  if (error instanceof GameFinishedError) return true
  if (readCode(error) === GAME_FINISHED_SQLSTATE) return true
  return GAME_FINISHED_MESSAGE.test(readMessage(error))
}

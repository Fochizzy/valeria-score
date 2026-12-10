// Joining a table by its code goes through the join_session_by_code RPC
// (supabase/migrations/20261210075142). Sessions are readable only by the
// people at the table, so the app cannot look a code up itself; the RPC does
// the lookup and adds the caller to session_players in one step.

export type JoinedSession = {
  id: string
  join_code: string
  created_by: string
}

export const JOIN_SESSION_RPC = 'join_session_by_code'

const JOIN_CODE_LENGTH = 6

/** Upper-cases the code and drops anything that is not a letter or digit. */
export function normalizeJoinCode(joinCode: string) {
  return String(joinCode ?? '')
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase()
}

export function requireJoinCode(joinCode: string) {
  const normalized = normalizeJoinCode(joinCode)

  if (normalized.length !== JOIN_CODE_LENGTH) {
    throw new Error('Enter the 6-character join code.')
  }

  return normalized
}

/**
 * Reads the RPC's jsonb result. null means no session has that code, which
 * callers show as "Game not found".
 */
export function parseJoinedSession(data: unknown): JoinedSession | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return null
  }

  const row = data as Record<string, unknown>
  const id = typeof row.id === 'string' ? row.id : ''
  const joinCode = typeof row.join_code === 'string' ? row.join_code : ''
  const createdBy = typeof row.created_by === 'string' ? row.created_by : ''

  if (!id || !joinCode) {
    return null
  }

  return {
    id,
    join_code: joinCode,
    created_by: createdBy,
  }
}

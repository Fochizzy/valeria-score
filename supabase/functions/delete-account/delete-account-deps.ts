import type { DeleteAccountAndDataDeps } from './delete-account-service.ts'

type AdminQueryResult<T = unknown> = {
  data?: T | null
  error?: unknown | null
}

type DeleteAccountAdminClient = {
  from: (table: string) => {
    select: (columns: string) => {
      eq: (field: string, value: string) => Promise<AdminQueryResult<{ id: string }[]>>
    }
    delete: () => {
      in: (field: string, values: string[]) => Promise<AdminQueryResult>
      eq: (field: string, value: string) => Promise<AdminQueryResult>
    }
    update: (payload: Record<string, unknown>) => {
      eq: (field: string, value: string) => Promise<AdminQueryResult>
    }
  }
  auth: {
    admin: {
      deleteUser: (userId: string) => Promise<AdminQueryResult>
    }
  }
}

function throwIfError(result: AdminQueryResult) {
  if (result.error) {
    throw result.error
  }
}

async function selectIdsByEq(
  admin: DeleteAccountAdminClient,
  table: string,
  field: string,
  value: string
) {
  const result = await admin.from(table).select('id').eq(field, value)
  throwIfError(result)
  return (result.data ?? []).map((row) => row.id)
}

async function deleteByIn(
  admin: DeleteAccountAdminClient,
  table: string,
  field: string,
  values: string[]
) {
  const result = await admin.from(table).delete().in(field, values)
  throwIfError(result)
}

async function deleteByEq(
  admin: DeleteAccountAdminClient,
  table: string,
  field: string,
  value: string
) {
  const result = await admin.from(table).delete().eq(field, value)
  throwIfError(result)
}

async function updateByEq(
  admin: DeleteAccountAdminClient,
  table: string,
  payload: Record<string, unknown>,
  field: string,
  value: string
) {
  const result = await admin.from(table).update(payload).eq(field, value)
  throwIfError(result)
}

export function createDeleteAccountDeps(
  admin: DeleteAccountAdminClient
): DeleteAccountAndDataDeps {
  return {
    getOwnedSessionIds: (userId) => selectIdsByEq(admin, 'game_sessions', 'created_by', userId),
    getOwnedGuestProfileIds: (userId) =>
      selectIdsByEq(admin, 'guest_profiles', 'owner_user_id', userId),
    deletePlayerScoresBySessionIds: (sessionIds) =>
      deleteByIn(admin, 'player_scores', 'session_id', sessionIds),
    deleteSessionScoresBySessionIds: (sessionIds) =>
      deleteByIn(admin, 'session_scores', 'session_id', sessionIds),
    deleteSessionPlayersBySessionIds: (sessionIds) =>
      deleteByIn(admin, 'session_players', 'session_id', sessionIds),
    deleteGameSessionsByIds: (sessionIds) => deleteByIn(admin, 'game_sessions', 'id', sessionIds),
    deletePlayerScoresByGuestIds: (guestIds) =>
      deleteByIn(admin, 'player_scores', 'guest_profile_id', guestIds),
    deleteSessionScoresByGuestIds: (guestIds) =>
      deleteByIn(admin, 'session_scores', 'guest_profile_id', guestIds),
    deletePlayerScoresByUserId: (userId) => deleteByEq(admin, 'player_scores', 'user_id', userId),
    deletePlayerScoresByOwnerUserId: (userId) =>
      deleteByEq(admin, 'player_scores', 'owner_user_id', userId),
    deleteSessionScoresByOwnerUserId: (userId) =>
      deleteByEq(admin, 'session_scores', 'owner_user_id', userId),
    deleteSessionPlayersByUserId: (userId) =>
      deleteByEq(admin, 'session_players', 'user_id', userId),
    unlinkGuestProfilesByLinkedUserId: (userId) =>
      updateByEq(admin, 'guest_profiles', { linked_user_id: null }, 'linked_user_id', userId),
    deleteGuestProfilesByOwnerUserId: (userId) =>
      deleteByEq(admin, 'guest_profiles', 'owner_user_id', userId),
    deleteProfileById: (userId) => deleteByEq(admin, 'profiles', 'id', userId),
    deleteAuthUserById: async (userId) => {
      const result = await admin.auth.admin.deleteUser(userId)
      throwIfError(result)
    },
  }
}

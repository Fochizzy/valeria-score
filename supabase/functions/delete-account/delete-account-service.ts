// Account deletion runs in two steps:
//   1. public.delete_account_data(p_user_id), one SQL transaction that removes
//      or anonymizes everything the account owns in the database;
//   2. the auth user itself, through the admin API.
// If step 1 fails nothing is deleted. If step 2 fails the data is already
// gone and the request can be retried: step 1 finds nothing left to remove.
export const DELETE_ACCOUNT_DATA_RPC = 'delete_account_data'

export type DeleteAccountAndDataDeps = {
  deleteAccountData: (userId: string) => Promise<void>
  deleteAuthUserById: (userId: string) => Promise<void>
}

export async function deleteAccountAndData(
  userId: string,
  deps: DeleteAccountAndDataDeps
) {
  const safeUserId = String(userId ?? '').trim()

  if (!safeUserId) {
    throw new Error('Missing user id')
  }

  await deps.deleteAccountData(safeUserId)
  await deps.deleteAuthUserById(safeUserId)
}

// Claim-a-guest flow.
//
// Two surfaces:
//   - normalizeClaimGuestInput: cleans up the form input from create-user before
//     it gets stuffed into auth user_metadata via signUp's options.data.
//   - executePendingGuestClaim: called from the login flow on a fresh sign-in.
//     If user_metadata carries a pending claim, this dispatches the RPC, then
//     clears the metadata so we don't re-fire on every subsequent login.
//
// A claim needs the guest's Player ID and a claim code from the guest's host
// (Manage Data > Guest Profiles > Claim Code). The server checks the code
// (supabase/migrations/20261210120300_require_guest_claim_code.sql).

import { normalizePlayerId } from './player-id.ts'

export const CLAIM_GUEST_PUBLIC_PLAYER_ID_KEY = 'claim_guest_public_player_id'
export const CLAIM_GUEST_CLAIM_CODE_KEY = 'claim_guest_claim_code'

export type PendingGuestClaim = {
  publicPlayerId: string
  // null only for claims saved before codes existed; the server then accepts
  // the claim only if the guest is already linked to this account.
  claimCode: string | null
}

export type RawSignUpClaimMetadata = {
  [CLAIM_GUEST_PUBLIC_PLAYER_ID_KEY]?: string
  [CLAIM_GUEST_CLAIM_CODE_KEY]?: string
}

/** Upper-cases a claim code and drops spaces, dashes and other separators. */
export function normalizeClaimCode(value: string | null | undefined) {
  return String(value ?? '')
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase()
    .slice(0, 16)
}

/**
 * Cleans the create-user form values into the shape that should be persisted
 * onto the new auth user as metadata. Returns null when the user didn't fill
 * out the claim section at all.
 */
export function normalizeClaimGuestInput(
  input: { publicPlayerId: string; claimCode?: string | null } | null | undefined
): PendingGuestClaim | null {
  if (!input) return null
  const rawPlayerId = String(input.publicPlayerId ?? '')
  const rawClaimCode = String(input.claimCode ?? '')
  const hasAnyInput = rawPlayerId.trim().length > 0 || rawClaimCode.trim().length > 0
  const publicPlayerId = normalizePlayerId(rawPlayerId)
  const claimCode = normalizeClaimCode(rawClaimCode)
  if (!hasAnyInput) return null
  if (!publicPlayerId) {
    throw new Error('To claim a guest account, enter the guest Player ID.')
  }
  if (!claimCode) {
    throw new Error(
      "Enter the claim code from the guest's host. They can make one in Manage Data."
    )
  }
  return { publicPlayerId, claimCode }
}

/**
 * Builds the user_metadata snippet to merge into supabase.auth.signUp's
 * options.data. Falls through to {} when no claim is pending so callers can
 * always spread the result.
 */
export function buildSignUpClaimMetadata(
  pending: PendingGuestClaim | null | undefined
): RawSignUpClaimMetadata {
  if (!pending) return {}
  const metadata: RawSignUpClaimMetadata = {
    [CLAIM_GUEST_PUBLIC_PLAYER_ID_KEY]: pending.publicPlayerId,
  }
  if (pending.claimCode) {
    metadata[CLAIM_GUEST_CLAIM_CODE_KEY] = pending.claimCode
  }
  return metadata
}

/** The user_metadata update that clears a pending claim after it succeeds. */
export function buildClearedClaimMetadata() {
  return {
    [CLAIM_GUEST_PUBLIC_PLAYER_ID_KEY]: null,
    [CLAIM_GUEST_CLAIM_CODE_KEY]: null,
  }
}

/**
 * Reads the pending-claim fields off user_metadata. Returns null when one or
 * both are missing/empty.
 */
export function readPendingGuestClaim(
  metadata: Record<string, unknown> | null | undefined
): PendingGuestClaim | null {
  if (!metadata) return null
  const rawPlayerId = metadata[CLAIM_GUEST_PUBLIC_PLAYER_ID_KEY]
  const publicPlayerId =
    typeof rawPlayerId === 'string' ? normalizePlayerId(rawPlayerId) : ''
  if (!publicPlayerId) return null
  const rawClaimCode = metadata[CLAIM_GUEST_CLAIM_CODE_KEY]
  const claimCode =
    typeof rawClaimCode === 'string' ? normalizeClaimCode(rawClaimCode) : ''
  return { publicPlayerId, claimCode: claimCode || null }
}

export type ClaimGuestRpcResult = {
  guest_id: string
  guest_display_name: string
  guest_public_player_id: string
  scores_transferred: number
}

export type ExecuteClaimDeps = {
  callClaimRpc: (input: PendingGuestClaim) => Promise<{
    data: ClaimGuestRpcResult | null
    error: { message?: string | null } | null
  }>
  // Clears the pending fields off user_metadata. We only call it on success.
  clearPendingMetadata: () => Promise<void>
}

export type ExecuteClaimResult =
  | { status: 'no-pending-claim' }
  | { status: 'claimed'; result: ClaimGuestRpcResult }
  | { status: 'failed'; message: string }

/**
 * Idempotent: if there's a pending claim in user_metadata, dispatch it.
 * - On success: clears metadata so it doesn't re-fire next login.
 * - On failure: leaves the metadata in place (the user can retry by logging in
 *   again or via a future settings UI), but returns a `failed` status with
 *   the surfaced message so the UI can show a non-blocking notice.
 */
export async function executePendingGuestClaim(
  metadata: Record<string, unknown> | null | undefined,
  deps: ExecuteClaimDeps
): Promise<ExecuteClaimResult> {
  const pending = readPendingGuestClaim(metadata)
  if (!pending) return { status: 'no-pending-claim' }

  const { data, error } = await deps.callClaimRpc(pending)

  if (error || !data) {
    return {
      status: 'failed',
      message: error?.message ?? 'We could not claim that guest account right now.',
    }
  }

  // The claim itself is done and cannot be replayed — the RPC deletes the
  // guest row. Letting a failure here escape would fail the whole sign-in for
  // a claim that actually succeeded, and every later sign-in would re-read the
  // uncleared metadata and hit 'No unclaimed guest matches that Player ID'
  // forever. Swallow it: the worst case is one non-blocking notice next login.
  try {
    await deps.clearPendingMetadata()
  } catch {
    // Intentionally ignored — see above.
  }

  return { status: 'claimed', result: data }
}

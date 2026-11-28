import { normalizeScoreInputs, type ScoreInputs } from './scoring.ts'

export type ScoreLookupFilter = {
  field: 'id' | 'guest_profile_id' | 'owner_user_id' | 'user_id'
  value: string
}

export type ScoreLookup = {
  kind: 'guest' | 'player'
  updateOnly: boolean
  eqFilters: ScoreLookupFilter[]
}

type ResolveScoreLookupContextInput = {
  guestMode?: boolean
  guestEntryId?: string | null
  guestProfileId?: string | null
  userId?: string | null
  ownerUserId?: string | null
}

type BuildScorePayloadInput = {
  sessionId: string
  dukeSlug: string
  inputs: ScoreInputs
  totalScore: number
  updatedAt: string
  lockScore?: boolean
  includedInStats?: boolean
  guestMode?: boolean
  userId: string
  ownerUserId?: string | null
  guestName?: string | null
  guestProfileId?: string | null
}

function normalizeText(value: string | null | undefined) {
  return String(value ?? '').trim()
}

export function resolveScoreLookupContext({
  guestMode,
  guestEntryId,
  guestProfileId,
  userId,
  ownerUserId,
}: ResolveScoreLookupContextInput) {
  if (guestMode) {
    const safeGuestEntryId = normalizeText(guestEntryId)
    const safeGuestProfileId = normalizeText(guestProfileId)
    const safeOwnerUserId = normalizeText(ownerUserId) || normalizeText(userId)

    if (safeGuestEntryId && safeOwnerUserId) {
      return {
        lookup: {
          kind: 'guest' as const,
          updateOnly: true,
          eqFilters: [
            { field: 'id' as const, value: safeGuestEntryId },
            { field: 'owner_user_id' as const, value: safeOwnerUserId },
          ],
        },
        missingIdentityMessage: 'Guest score requires a guest player.',
      }
    }

    if (safeGuestProfileId && safeOwnerUserId) {
      return {
        lookup: {
          kind: 'guest' as const,
          updateOnly: false,
          eqFilters: [
            { field: 'guest_profile_id' as const, value: safeGuestProfileId },
            { field: 'owner_user_id' as const, value: safeOwnerUserId },
          ],
        },
        missingIdentityMessage: 'Guest score requires a guest player.',
      }
    }

    return {
      lookup: null,
      missingIdentityMessage: 'Guest score requires a guest player.',
    }
  }

  const safeUserId = normalizeText(userId)

  return {
    lookup: safeUserId
      ? {
          kind: 'player' as const,
          updateOnly: false,
          eqFilters: [{ field: 'user_id' as const, value: safeUserId }],
        }
      : null,
    missingIdentityMessage: 'No authenticated user',
  }
}

export function buildScorePayload({
  sessionId,
  dukeSlug,
  inputs,
  totalScore,
  updatedAt,
  lockScore,
  includedInStats,
  guestMode,
  userId,
  ownerUserId,
  guestName,
  guestProfileId,
}: BuildScorePayloadInput) {
  const payload = {
    session_id: sessionId,
    duke_slug: dukeSlug,
    inputs,
    total_score: totalScore,
    game_locked: Boolean(lockScore),
    included_in_stats: Boolean(includedInStats),
    updated_at: updatedAt,
    placement: null,
    is_winner: false,
  }

  if (guestMode) {
    return {
      ...payload,
      user_id: null,
      owner_user_id: normalizeText(ownerUserId) || userId,
      is_guest: true,
      guest_name: normalizeText(guestName) || null,
      guest_profile_id: normalizeText(guestProfileId) || null,
    }
  }

  return {
    ...payload,
    user_id: userId,
    owner_user_id: null,
    is_guest: false,
    guest_name: null,
    guest_profile_id: null,
  }
}

export function mapExistingScoreRow(row: any) {
  return {
    id: String(row.id),
    duke_slug: row.duke_slug ?? null,
    total_score: Number(row.total_score ?? 0),
    inputs: normalizeScoreInputs(row.inputs ?? {}),
    updated_at: row.updated_at ?? '',
    guest_name: row.guest_name ?? null,
    is_guest: Boolean(row.is_guest),
    guest_profile_id: row.guest_profile_id ?? null,
    game_locked: Boolean(row.game_locked),
  }
}

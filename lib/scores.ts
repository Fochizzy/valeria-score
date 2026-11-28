import { supabase } from './supabase'
import type { StatKey } from '../data/cards'
import {
  buildScorePayload,
  mapExistingScoreRow,
  resolveScoreLookupContext,
  type ScoreLookup,
} from './score-persistence-state'

export type ScoreInputs = Record<StatKey, number>

export type ExistingScoreRow = {
  id: string
  duke_slug: string | null
  total_score: number
  inputs: ScoreInputs
  updated_at: string
  guest_name: string | null
  is_guest: boolean
  guest_profile_id: string | null
  game_locked: boolean
}

export type SaveScoreOptions = {
  lockScore?: boolean
  guestMode?: boolean
  guestName?: string | null
  guestProfileId?: string | null
  guestEntryId?: string | null
  ownerUserId?: string | null
  includedInStats?: boolean
}

async function getAuthenticatedUserId() {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser()

  if (error || !user) throw new Error('No authenticated user')
  return user.id
}

function applyScoreLookupFilters(query: any, lookup: ScoreLookup) {
  return lookup.eqFilters.reduce(
    (current, filter) => current.eq(filter.field, filter.value),
    query
  )
}

async function findExistingScoreId(sessionId: string, lookup: ScoreLookup) {
  const query = applyScoreLookupFilters(
    supabase
      .from('player_scores')
      .select('id')
      .eq('session_id', sessionId)
      .limit(1),
    lookup
  )

  const { data, error } = await query.maybeSingle()
  if (error) throw error

  return data?.id ? String(data.id) : null
}

export async function saveMyScore(
  sessionId: string,
  dukeSlug: string,
  inputs: ScoreInputs,
  totalScore: number,
  options?: SaveScoreOptions
) {
  const userId = await getAuthenticatedUserId()

  if (!sessionId) throw new Error('Missing session ID')
  if (!dukeSlug) throw new Error('Missing duke selection')

  const guestMode = Boolean(options?.guestMode)

  if (guestMode && !options?.guestProfileId && !options?.guestName?.trim()) {
    throw new Error('Guest score requires a guest player.')
  }

  const lookupContext = resolveScoreLookupContext({
    guestMode,
    guestEntryId: options?.guestEntryId ?? null,
    guestProfileId: options?.guestProfileId ?? null,
    userId,
    ownerUserId: options?.ownerUserId ?? null,
  })

  if (!lookupContext.lookup) {
    throw new Error(lookupContext.missingIdentityMessage)
  }

  const payload = buildScorePayload({
    sessionId,
    dukeSlug,
    inputs,
    totalScore,
    updatedAt: new Date().toISOString(),
    lockScore: options?.lockScore,
    includedInStats: options?.includedInStats,
    guestMode,
    userId,
    ownerUserId: options?.ownerUserId ?? null,
    guestName: options?.guestName ?? null,
    guestProfileId: options?.guestProfileId ?? null,
  })

  if (lookupContext.lookup.updateOnly) {
    const query = applyScoreLookupFilters(
      supabase.from('player_scores').update(payload),
      lookupContext.lookup
    )

    const { error } = await query
    if (error) throw error
    return
  }

  const existingId = await findExistingScoreId(sessionId, lookupContext.lookup)

  if (existingId) {
    const { error: updateError } = await supabase
      .from('player_scores')
      .update(payload)
      .eq('id', existingId)

    if (updateError) throw updateError
    return
  }

  const { error: insertError } = await supabase.from('player_scores').insert(payload)
  if (insertError) throw insertError
}

export async function setMyScoreLocked(
  sessionId: string,
  locked: boolean,
  options?: {
    guestProfileId?: string | null
    guestEntryId?: string | null
    guestMode?: boolean
  }
) {
  const userId = await getAuthenticatedUserId()

  const lookupContext = resolveScoreLookupContext({
    guestMode: options?.guestMode,
    guestEntryId: options?.guestEntryId ?? null,
    guestProfileId: options?.guestProfileId ?? null,
    userId,
    ownerUserId: userId,
  })

  if (!lookupContext.lookup) {
    throw new Error(lookupContext.missingIdentityMessage)
  }

  let query = supabase
    .from('player_scores')
    .update({
      game_locked: locked,
      updated_at: new Date().toISOString(),
    })
    .eq('session_id', sessionId)

  query = applyScoreLookupFilters(query, lookupContext.lookup)

  const { error } = await query
  if (error) throw error
}

export async function loadMyExistingScore(
  sessionId: string,
  options?: {
    guestProfileId?: string | null
    guestEntryId?: string | null
    guestMode?: boolean
  }
) {
  const userId = await getAuthenticatedUserId()

  const lookupContext = resolveScoreLookupContext({
    guestMode: options?.guestMode,
    guestEntryId: options?.guestEntryId ?? null,
    guestProfileId: options?.guestProfileId ?? null,
    userId,
    ownerUserId: userId,
  })

  if (!lookupContext.lookup) {
    throw new Error(lookupContext.missingIdentityMessage)
  }

  let query = supabase
    .from('player_scores')
    .select(
      'id, duke_slug, total_score, inputs, updated_at, guest_name, is_guest, guest_profile_id, game_locked'
    )
    .eq('session_id', sessionId)
    .limit(1)

  query = applyScoreLookupFilters(query, lookupContext.lookup)

  const { data, error } = await query.maybeSingle()
  if (error) throw error

  return data ? (mapExistingScoreRow(data) as ExistingScoreRow) : null
}

export async function deleteMyScore(
  sessionId: string,
  options?: {
    guestProfileId?: string | null
    guestEntryId?: string | null
    guestMode?: boolean
  }
) {
  const userId = await getAuthenticatedUserId()

  const lookupContext = resolveScoreLookupContext({
    guestMode: options?.guestMode,
    guestEntryId: options?.guestEntryId ?? null,
    guestProfileId: options?.guestProfileId ?? null,
    userId,
    ownerUserId: userId,
  })

  if (!lookupContext.lookup) {
    throw new Error(lookupContext.missingIdentityMessage)
  }

  let query = supabase
    .from('player_scores')
    .delete()
    .eq('session_id', sessionId)

  query = applyScoreLookupFilters(query, lookupContext.lookup)

  const { error } = await query
  if (error) throw error
}

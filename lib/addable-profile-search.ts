// Wrapper around the search_addable_profiles RPC. It runs SECURITY DEFINER on
// the server because regular users can't freely scan other profiles via RLS.
// Guests found here are added directly; players are invited
// (lib/session-invites.ts).

import { supabase } from './supabase'

export type AddableProfileKind = 'guest' | 'player'

// search_addable_profiles returns nothing for shorter queries.
export const MIN_ADDABLE_PROFILE_QUERY_LENGTH = 3

export function isAddableProfileQueryLongEnough(query: string) {
  return query.trim().length >= MIN_ADDABLE_PROFILE_QUERY_LENGTH
}

export type AddableProfile = {
  kind: AddableProfileKind
  refId: string
  displayName: string
  publicPlayerId: string | null
}

type RawSearchRow = {
  kind: AddableProfileKind
  ref_id: string
  display_name: string | null
  public_player_id: string | null
}

export async function searchAddableProfiles(
  query: string,
  sessionId: string
): Promise<AddableProfile[]> {
  const trimmed = query.trim()
  if (!isAddableProfileQueryLongEnough(trimmed)) return []
  if (!sessionId) return []

  const { data, error } = await supabase.rpc('search_addable_profiles', {
    p_query: trimmed,
    p_session_id: sessionId,
  })

  if (error) throw error

  return ((data ?? []) as RawSearchRow[]).map((row) => ({
    kind: row.kind,
    refId: row.ref_id,
    displayName: row.display_name?.trim() || '',
    publicPlayerId: row.public_player_id ?? null,
  }))
}

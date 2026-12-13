import { cards } from '../data/cards.ts'
import {
  buildCardsLookup,
  buildPlayerCategoryStats,
  type GameCategorySource,
  type PlayerCategoryStats,
} from './score-category-breakdown.ts'
import { supabase } from './supabase.ts'

import { parsePlayerKey, type PlayerKeyParts } from './player-key.ts'
import { hasStoredOutcome, resolveIsWinner } from './session-outcome.ts'

export { parsePlayerKey, type PlayerKeyParts }

type PlayerScoreRow = {
  id: string
  session_id: string
  duke_slug: string | null
  score_total: number | null
  inputs: unknown
  owner_user_id: string | null
  guest_profile_id: string | null
  updated_at: string | null
  placement: number | null
  is_winner: boolean | null
}

type PeerScoreRow = {
  id: string
  session_id: string
  score_total: number | null
  updated_at: string | null
}

const cardsLookup = buildCardsLookup(cards)

function emptyStats(): PlayerCategoryStats {
  return buildPlayerCategoryStats([], cardsLookup)
}

export async function loadPlayerCategoryStats(
  playerKey: string | null | undefined
): Promise<PlayerCategoryStats> {
  const parts = parsePlayerKey(playerKey)
  if (!parts) return emptyStats()

  let playerQuery = supabase
    .from('session_scores')
    .select(
      'id, session_id, duke_slug, score_total, inputs, owner_user_id, guest_profile_id, updated_at, placement, is_winner'
    )
    .eq('game_locked', true)
    .eq('included_in_stats', true)
    .not('duke_slug', 'is', null)
    .neq('duke_slug', 'no-duke-selected')

  if (parts.type === 'user') {
    playerQuery = playerQuery
      .eq('owner_user_id', parts.userId)
      .is('guest_profile_id', null)
  } else {
    playerQuery = playerQuery.eq('guest_profile_id', parts.guestProfileId)
  }

  const { data: playerRowsRaw, error: playerErr } = await playerQuery
  if (playerErr) throw playerErr

  const playerRows = (playerRowsRaw ?? []) as PlayerScoreRow[]
  if (playerRows.length === 0) return emptyStats()

  // Wins come from the result the finish stored, tiebreak included. Only
  // games finished before results were stored need the other seats, so they
  // can be ranked by score instead.
  const fallbackSessionIds = Array.from(
    new Set(
      playerRows
        .filter((row) => !hasStoredOutcome(row))
        .map((row) => row.session_id)
        .filter(Boolean)
    )
  )

  const peersBySession = new Map<string, PeerScoreRow[]>()
  if (fallbackSessionIds.length > 0) {
    const { data: peerRowsRaw, error: peerErr } = await supabase
      .from('session_scores')
      .select('id, session_id, score_total, updated_at')
      .in('session_id', fallbackSessionIds)
      .eq('game_locked', true)

    if (peerErr) throw peerErr

    for (const peer of (peerRowsRaw ?? []) as PeerScoreRow[]) {
      const sessionId = String(peer.session_id ?? '')
      if (!sessionId) continue
      const bucket = peersBySession.get(sessionId)
      if (bucket) bucket.push(peer)
      else peersBySession.set(sessionId, [peer])
    }
  }

  const games: GameCategorySource[] = []
  for (const row of playerRows) {
    const dukeSlug = typeof row.duke_slug === 'string' ? row.duke_slug.trim() : ''
    if (!dukeSlug) continue

    games.push({
      duke_slug: dukeSlug,
      inputs: (row.inputs ?? {}) as Partial<Record<string, number>> as never,
      is_winner: resolveIsWinner(row, peersBySession.get(String(row.session_id)) ?? []),
    })
  }

  return buildPlayerCategoryStats(games, cardsLookup)
}

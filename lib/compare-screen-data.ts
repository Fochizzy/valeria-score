import { formatDukeName } from './duke-names.ts'

export type CompareScoreRow = {
  id: string
  session_id: string
  user_id: string | null
  owner_user_id: string | null
  guest_name: string | null
  is_guest: boolean
  total_score: number
  game_locked: boolean
  duke_slug: string | null
  placement: number | null
  is_winner: boolean | null
}

export type CompareProfileRow = {
  id: string
  display_name: string | null
  public_player_id: string | null
}

export type CompareEntry = {
  id: string
  scoreId: string
  label: string
  playerId: string | null
  totalScore: number
  locked: boolean
  isGuest: boolean
  userId: string | null
  dukeSlug: string | null
  dukeName: string
  placement: number | null
  isWinner: boolean
}

export function buildCompareEntries(
  scoreRows: CompareScoreRow[],
  profileRows: CompareProfileRow[]
) {
  const profileMap = new Map(profileRows.map((profile) => [profile.id, profile]))

  return scoreRows
    .map((row) => {
      const profile = row.user_id ? profileMap.get(row.user_id) : undefined
      const label = row.is_guest
        ? row.guest_name || 'Guest Player'
        : profile?.display_name || profile?.public_player_id || 'Player'

      return {
        id: row.id,
        scoreId: row.id,
        label,
        playerId: row.is_guest ? null : profile?.public_player_id || null,
        totalScore: Number(row.total_score || 0),
        locked: Boolean(row.game_locked),
        isGuest: Boolean(row.is_guest),
        userId: row.user_id,
        dukeSlug: row.duke_slug ?? null,
        dukeName: formatDukeName(row.duke_slug),
        placement: row.placement ?? null,
        isWinner: Boolean(row.is_winner),
      }
    })
    .sort((left, right) => {
      if ((left.placement ?? 9999) !== (right.placement ?? 9999)) {
        return (left.placement ?? 9999) - (right.placement ?? 9999)
      }

      return right.totalScore - left.totalScore
    })
}

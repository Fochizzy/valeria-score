import { formatDukeName } from './duke-names.ts'

export type DukeStatsPlayerType = 'user' | 'guest' | null

export type DukeStatsRow = {
  duke_slug: string
  games_played: number
  avg_score: number
  avg_score_per_player: number
  win_percentage: number
  second_percentage: number
  third_percentage: number
  best_score: number
  most_wins_player_type: DukeStatsPlayerType
  most_wins_player_key: string | null
  wins_with_duke: number | null
  best_avg_player_type: DukeStatsPlayerType
  best_avg_player_key: string | null
  avg_with_duke: number | null
}

export type DukeStatsProfileRow = {
  id: string
  display_name: string | null
}

export type DukeStatsGuestProfileRow = {
  id: string
  display_name: string
  public_player_id: string
}

export type ResolvedDukeStatsRow = DukeStatsRow & {
  most_wins_player_name: string
  best_avg_player_name: string
  duke_name: string
}

function normalizeText(value: string | null | undefined) {
  return typeof value === 'string' ? value.trim() : ''
}

function resolveUserName(displayName: string | null | undefined) {
  return normalizeText(displayName) || 'Unknown Player'
}

function resolveGuestName(displayName: string | null | undefined, publicPlayerId: string | null | undefined) {
  const normalizedName = normalizeText(displayName)
  const normalizedPlayerId = normalizeText(publicPlayerId)

  if (normalizedName && normalizedPlayerId) {
    return `${normalizedName} (${normalizedPlayerId})`
  }

  return normalizedName || normalizedPlayerId || 'Unknown Guest'
}

function resolveNamedPlayer(
  playerType: DukeStatsPlayerType,
  playerKey: string | null,
  profileMap: Map<string, string>,
  guestMap: Map<string, string>
) {
  if (!playerKey) {
    return '-'
  }

  if (playerType === 'user') {
    return profileMap.get(playerKey) || 'Unknown Player'
  }

  if (playerType === 'guest') {
    return guestMap.get(playerKey) || 'Unknown Guest'
  }

  return '-'
}

export function collectDukeStatsPlayerKeys(rows: DukeStatsRow[]) {
  const userIds = new Set<string>()
  const guestIds = new Set<string>()

  for (const row of rows) {
    if (row.most_wins_player_type === 'user' && row.most_wins_player_key) {
      userIds.add(row.most_wins_player_key)
    }

    if (row.best_avg_player_type === 'user' && row.best_avg_player_key) {
      userIds.add(row.best_avg_player_key)
    }

    if (row.most_wins_player_type === 'guest' && row.most_wins_player_key) {
      guestIds.add(row.most_wins_player_key)
    }

    if (row.best_avg_player_type === 'guest' && row.best_avg_player_key) {
      guestIds.add(row.best_avg_player_key)
    }
  }

  return {
    userIds: [...userIds],
    guestIds: [...guestIds],
  }
}

export function resolveDukeStatsRows(
  rows: DukeStatsRow[],
  profileRows: DukeStatsProfileRow[],
  guestRows: DukeStatsGuestProfileRow[]
): ResolvedDukeStatsRow[] {
  const profileMap = new Map(
    profileRows.map((profile) => [profile.id, resolveUserName(profile.display_name)])
  )
  const guestMap = new Map(
    guestRows.map((guest) => [
      guest.id,
      resolveGuestName(guest.display_name, guest.public_player_id),
    ])
  )

  return rows.map((row) => ({
    ...row,
    most_wins_player_name: resolveNamedPlayer(
      row.most_wins_player_type,
      row.most_wins_player_key,
      profileMap,
      guestMap
    ),
    best_avg_player_name: resolveNamedPlayer(
      row.best_avg_player_type,
      row.best_avg_player_key,
      profileMap,
      guestMap
    ),
    duke_name: formatDukeName(row.duke_slug, { emptyLabel: 'No Duke Selected' }),
  }))
}

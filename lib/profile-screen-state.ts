export type ProfileScoreRow = {
  session_id: string
  user_id: string | null
  guest_profile_id: string | null
  duke_slug: string
  total_score: number
  updated_at: string
}

export type ProfileSessionStat = {
  sessionId: string
  dukeSlug: string
  totalScore: number
  rank: number
  playerCount: number
  updatedAt: string
}

export type ProfileGuestProfile = {
  id: string
  display_name: string
  contact_email: string | null
  public_player_id: string
}

export type ProfileGuestStat = {
  wins: number
  losses: number
  topDuke: string
  totalGames: number
}

export type ProfileSummary = {
  totalGames: number
  wins: number
  losses: number
  averageFinish: string
  topDukes: [string, number][]
}

export function formatProfileDate(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Unknown date'
  return date.toLocaleDateString()
}

export function buildProfileHistory(
  myScores: ProfileScoreRow[],
  allSessionScores: ProfileScoreRow[]
) {
  const grouped = new Map<string, ProfileScoreRow[]>()

  for (const row of allSessionScores) {
    const bucket = grouped.get(row.session_id) ?? []
    bucket.push(row)
    grouped.set(row.session_id, bucket)
  }

  return myScores
    .map((row) => {
      const sessionRows = (grouped.get(row.session_id) ?? []).sort(
        (left, right) => right.total_score - left.total_score
      )

      const rank =
        sessionRows.findIndex((sessionRow) => sessionRow.user_id === row.user_id) + 1

      return {
        sessionId: row.session_id,
        dukeSlug: row.duke_slug,
        totalScore: row.total_score,
        rank,
        playerCount: sessionRows.length,
        updatedAt: row.updated_at,
      }
    })
    .sort(
      (left, right) =>
        new Date(right.updatedAt).getTime() - new Date(left.updatedAt).getTime()
    )
}

export function buildProfileGuestStats(
  guestProfiles: ProfileGuestProfile[],
  guestScoreRows: ProfileScoreRow[],
  allScoresAcrossSessions: ProfileScoreRow[]
) {
  const sessionsMap = new Map<string, ProfileScoreRow[]>()

  for (const row of allScoresAcrossSessions) {
    const bucket = sessionsMap.get(row.session_id) ?? []
    bucket.push(row)
    sessionsMap.set(row.session_id, bucket)
  }

  const nextGuestStats: Record<string, ProfileGuestStat> = {}

  for (const guest of guestProfiles) {
    const guestRowsForProfile = guestScoreRows.filter(
      (row) => row.guest_profile_id === guest.id
    )

    let wins = 0
    let losses = 0
    const dukeCounts = new Map<string, number>()

    for (const row of guestRowsForProfile) {
      const sessionRows = (sessionsMap.get(row.session_id) ?? []).sort(
        (left, right) => right.total_score - left.total_score
      )

      const rank =
        sessionRows.findIndex(
          (sessionRow) =>
            sessionRow.guest_profile_id === row.guest_profile_id &&
            sessionRow.session_id === row.session_id &&
            sessionRow.updated_at === row.updated_at
        ) + 1

      if (rank === 1) wins += 1
      else losses += 1

      dukeCounts.set(row.duke_slug, (dukeCounts.get(row.duke_slug) ?? 0) + 1)
    }

    nextGuestStats[guest.id] = {
      wins,
      losses,
      topDuke: [...dukeCounts.entries()].sort((left, right) => right[1] - left[1])[0]?.[0] ?? '',
      totalGames: guestRowsForProfile.length,
    }
  }

  return nextGuestStats
}

export function buildProfileSummary(history: ProfileSessionStat[]): ProfileSummary {
  const totalGames = history.length
  const wins = history.filter((item) => item.rank === 1).length
  const losses = totalGames - wins
  const averageFinish =
    totalGames > 0
      ? (history.reduce((sum, item) => sum + item.rank, 0) / totalGames).toFixed(2)
      : '0.00'

  const dukeCounts = new Map<string, number>()

  for (const game of history) {
    dukeCounts.set(game.dukeSlug, (dukeCounts.get(game.dukeSlug) ?? 0) + 1)
  }

  return {
    totalGames,
    wins,
    losses,
    averageFinish,
    topDukes: [...dukeCounts.entries()].sort((left, right) => right[1] - left[1]).slice(0, 5),
  }
}

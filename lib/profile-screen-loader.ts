import { supabase } from './supabase.ts'
import {
  buildProfileGuestStats,
  buildProfileHistory,
  type ProfileGuestProfile,
  type ProfileGuestStat,
  type ProfileScoreRow,
  type ProfileSessionStat,
} from './profile-screen-state.ts'

export type ProfileScreenData = {
  displayName: string
  history: ProfileSessionStat[]
  sharedGuestProfiles: ProfileGuestProfile[]
  guestStats: Record<string, ProfileGuestStat>
}

function createEmptyProfileScreenData(displayName = 'Player'): ProfileScreenData {
  return {
    displayName,
    history: [],
    sharedGuestProfiles: [],
    guestStats: {},
  }
}

export async function loadProfileScreenData(): Promise<ProfileScreenData> {
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser()

  if (userError) {
    throw userError
  }

  if (!user) {
    return createEmptyProfileScreenData()
  }

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('display_name')
    .eq('id', user.id)
    .maybeSingle()

  if (profileError) {
    throw profileError
  }

  const displayName =
    typeof profile?.display_name === 'string' && profile.display_name.trim()
      ? profile.display_name
      : 'Player'

  const { data: myScores, error: myScoresError } = await supabase
    .from('player_scores')
    .select('session_id, user_id, guest_profile_id, duke_slug, total_score, updated_at')
    .eq('user_id', user.id)
    .order('updated_at', { ascending: false })

  if (myScoresError) {
    throw myScoresError
  }

  const safeMyScores = (myScores ?? []) as ProfileScoreRow[]
  const sessionIds = [...new Set(safeMyScores.map((row) => row.session_id))]

  let history: ProfileSessionStat[] = []

  if (sessionIds.length > 0) {
    const { data: allSessionScores, error: allError } = await supabase
      .from('player_scores')
      .select('session_id, user_id, guest_profile_id, duke_slug, total_score, updated_at')
      .in('session_id', sessionIds)

    if (allError) {
      throw allError
    }

    history = buildProfileHistory(
      safeMyScores,
      (allSessionScores ?? []) as ProfileScoreRow[]
    )
  }

  const { data: guestRows, error: guestRowsError } = await supabase
    .from('player_scores')
    .select('guest_profile_id')
    .eq('owner_user_id', user.id)
    .not('guest_profile_id', 'is', null)

  if (guestRowsError) {
    throw guestRowsError
  }

  const guestIds = [
    ...new Set((guestRows ?? []).map((row: any) => row.guest_profile_id).filter(Boolean)),
  ]

  if (guestIds.length === 0) {
    return {
      displayName,
      history,
      sharedGuestProfiles: [],
      guestStats: {},
    }
  }

  const { data: guestProfiles, error: guestProfilesError } = await supabase
    .from('guest_profiles')
    .select('id, display_name, contact_email, public_player_id')
    .in('id', guestIds)

  if (guestProfilesError) {
    throw guestProfilesError
  }

  const sharedGuestProfiles = (guestProfiles ?? []) as ProfileGuestProfile[]

  const { data: guestScoreRows, error: guestScoresError } = await supabase
    .from('player_scores')
    .select('session_id, user_id, guest_profile_id, duke_slug, total_score, updated_at')
    .in('guest_profile_id', guestIds)

  if (guestScoresError) {
    throw guestScoresError
  }

  const safeGuestScoreRows = (guestScoreRows ?? []) as ProfileScoreRow[]
  const allSessionIds = [...new Set(safeGuestScoreRows.map((row) => row.session_id))]

  let allScoresAcrossSessions: ProfileScoreRow[] = []

  if (allSessionIds.length > 0) {
    const { data, error } = await supabase
      .from('player_scores')
      .select('session_id, user_id, guest_profile_id, duke_slug, total_score, updated_at')
      .in('session_id', allSessionIds)

    if (error) {
      throw error
    }

    allScoresAcrossSessions = (data ?? []) as ProfileScoreRow[]
  }

  return {
    displayName,
    history,
    sharedGuestProfiles,
    guestStats: buildProfileGuestStats(
      sharedGuestProfiles,
      safeGuestScoreRows,
      allScoresAcrossSessions
    ),
  }
}

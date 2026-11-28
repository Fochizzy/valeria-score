import { supabase } from './supabase.ts'

export async function deleteManagedGuestProfile(guestId: string, userId: string) {
  const { error: scoresError } = await supabase
    .from('player_scores')
    .delete()
    .eq('guest_profile_id', guestId)
    .eq('owner_user_id', userId)

  if (scoresError) throw scoresError

  const { error: guestError } = await supabase
    .from('guest_profiles')
    .delete()
    .eq('id', guestId)
    .eq('owner_user_id', userId)

  if (guestError) throw guestError
}

export async function removeManagedUserHistory(userId: string) {
  const { error: myScoresError } = await supabase
    .from('player_scores')
    .delete()
    .eq('user_id', userId)

  if (myScoresError) throw myScoresError

  const { error: guestScoresError } = await supabase
    .from('player_scores')
    .delete()
    .eq('owner_user_id', userId)

  if (guestScoresError) throw guestScoresError

  const { error: sessionPlayersError } = await supabase
    .from('session_players')
    .delete()
    .eq('user_id', userId)

  if (sessionPlayersError) throw sessionPlayersError
}

export async function deleteManagedOwnedSession(sessionId: string, userId: string) {
  const { error: scoresError } = await supabase
    .from('player_scores')
    .delete()
    .eq('session_id', sessionId)

  if (scoresError) throw scoresError

  const { error: playersError } = await supabase
    .from('session_players')
    .delete()
    .eq('session_id', sessionId)

  if (playersError) throw playersError

  const { error: sessionError } = await supabase
    .from('game_sessions')
    .delete()
    .eq('id', sessionId)
    .eq('created_by', userId)

  if (sessionError) throw sessionError
}

export async function deleteManagedAccountAndData() {
  const { data, error } = await supabase.functions.invoke('delete-account', {
    body: {},
  })

  if (error) throw error
  if (data?.error) throw new Error(data.error)

  await supabase.auth.signOut()
}

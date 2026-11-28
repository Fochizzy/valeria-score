import {
  type ManageDataGuestProfileRow,
  type ManageDataSessionRow,
} from './manage-data-screen-state.ts'
import { supabase } from './supabase.ts'

export type ManageDataScreenData = {
  userId: string
  guestProfiles: ManageDataGuestProfileRow[]
  ownedSessions: ManageDataSessionRow[]
}

export async function loadManageDataScreenData(): Promise<ManageDataScreenData> {
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser()

  if (userError || !user) {
    throw new Error('No authenticated user')
  }

  const [
    { data: guests, error: guestsError },
    { data: sessions, error: sessionsError },
  ] = await Promise.all([
    supabase
      .from('guest_profiles')
      .select('id, display_name, public_player_id')
      .eq('owner_user_id', user.id)
      .order('display_name', { ascending: true }),
    supabase
      .from('game_sessions')
      .select('id, join_code, created_at')
      .eq('created_by', user.id)
      .order('created_at', { ascending: false }),
  ])

  if (guestsError) throw guestsError
  if (sessionsError) throw sessionsError

  return {
    userId: user.id,
    guestProfiles: (guests ?? []) as ManageDataGuestProfileRow[],
    ownedSessions: (sessions ?? []) as ManageDataSessionRow[],
  }
}

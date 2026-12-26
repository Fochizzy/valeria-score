// The guest seat this phone opened by link. Its player has no seat of their
// own, so opening the score sheet from the menu has to lead to the guest's.

import AsyncStorage from '@react-native-async-storage/async-storage'

import type { GuestSeat } from './no-account'
import { supabase } from './supabase'

const STORAGE_KEY = 'valeria:opened-guest-seat'

async function getUserId() {
  const { data } = await supabase.auth.getSession()
  return data.session?.user.id ?? null
}

export async function rememberOpenedGuestSeat(sessionId: string, guest: GuestSeat) {
  const userId = await getUserId()
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ sessionId, userId, guest }))
}

export async function forgetOpenedGuestSeat() {
  await AsyncStorage.removeItem(STORAGE_KEY)
}

export async function getOpenedGuestSeat(sessionId: string): Promise<GuestSeat | null> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY)
    if (!raw) return null

    const stored = JSON.parse(raw) as { sessionId?: string; userId?: string; guest?: GuestSeat }
    if (stored.sessionId !== sessionId || !stored.guest?.entryId) return null

    return stored.userId === (await getUserId()) ? stored.guest : null
  } catch {
    return null
  }
}

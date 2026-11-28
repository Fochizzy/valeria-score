import AsyncStorage from '@react-native-async-storage/async-storage'
import { ensureProfileRow } from './profile'
import { supabase } from './supabase'

const ACTIVE_SESSION_ID_KEY = 'active_session_id'
const ACTIVE_JOIN_CODE_KEY = 'active_join_code'

export type GameSessionLookup = {
  id: string
  join_code: string
  created_by: string
}

export async function setActiveSessionId(sessionId: string) {
  await AsyncStorage.setItem(ACTIVE_SESSION_ID_KEY, sessionId)
}

export async function getActiveSessionId() {
  return AsyncStorage.getItem(ACTIVE_SESSION_ID_KEY)
}

export async function clearActiveSessionId() {
  await AsyncStorage.removeItem(ACTIVE_SESSION_ID_KEY)
}

export async function setActiveJoinCode(joinCode: string) {
  await AsyncStorage.setItem(ACTIVE_JOIN_CODE_KEY, joinCode)
}

export async function getActiveJoinCode() {
  return AsyncStorage.getItem(ACTIVE_JOIN_CODE_KEY)
}

export async function clearActiveJoinCode() {
  await AsyncStorage.removeItem(ACTIVE_JOIN_CODE_KEY)
}

export async function clearActiveSessionState() {
  await Promise.all([
    AsyncStorage.removeItem(ACTIVE_SESSION_ID_KEY),
    AsyncStorage.removeItem(ACTIVE_JOIN_CODE_KEY),
  ])
}

export async function findSessionByJoinCode(joinCode: string): Promise<GameSessionLookup | null> {
  const normalizedCode = joinCode.trim().toUpperCase()

  if (!normalizedCode || normalizedCode.length !== 6) {
    throw new Error('Enter the 6-character join code.')
  }

  const { data, error } = await supabase
    .from('game_sessions')
    .select('id, join_code, created_by')
    .eq('join_code', normalizedCode)
    .maybeSingle()

  if (error) throw error
  return (data ?? null) as GameSessionLookup | null
}

export async function ensureCurrentUserInSession(sessionId: string) {
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser()

  if (userError || !user) {
    throw new Error('User not authenticated')
  }

  await ensureProfileRow()

  const { data: existing, error: existingError } = await supabase
    .from('session_players')
    .select('id')
    .eq('session_id', sessionId)
    .eq('user_id', user.id)
    .maybeSingle()

  if (existingError) throw existingError
  if (existing) return existing

  const { data, error } = await supabase
    .from('session_players')
    .insert({
      session_id: sessionId,
      user_id: user.id,
    })
    .select('id')
    .single()

  if (error) throw error
  return data
}

export async function joinSessionByCode(joinCode: string): Promise<GameSessionLookup> {
  const session = await findSessionByJoinCode(joinCode)

  if (!session) {
    throw new Error('No session matches that join code.')
  }

  await ensureCurrentUserInSession(session.id)

  await Promise.all([
    setActiveSessionId(session.id),
    setActiveJoinCode(session.join_code),
  ])

  return session
}

import { parseJoinedSession } from './join-session'
import { isLikelyNetworkError, runWithNetworkRetry } from './network-retry'
import {
  seatAtTable,
  singleFlight,
  type JoinIdentity,
  type Seat,
  type SeatDependencies,
} from './no-account'
import { loadSessionLockState } from './scores'
import { joinSessionByCode, setActiveJoinCode, setActiveSessionId } from './sessions'
import { supabase } from './supabase'

type UserWithName = { user_metadata?: { display_name?: unknown } | null }

function toIdentity(user: UserWithName): JoinIdentity {
  const name = user.user_metadata?.display_name

  return { name: typeof name === 'string' && name.trim() ? name.trim() : null }
}

async function getIdentity(): Promise<JoinIdentity | null> {
  const {
    data: { session },
    error,
  } = await supabase.auth.getSession()

  if (error) throw error

  return session?.user ? toIdentity(session.user) : null
}

const signInAsGuest = singleFlight(async (name: string): Promise<JoinIdentity> => {
  // Read again right before creating a guest: another tab, or a request that
  // looked lost, may have signed in since.
  const existing = await getIdentity()
  if (existing) return existing

  const { data, error } = await supabase.auth.signInAnonymously({
    options: { data: { display_name: name } },
  })

  if (error) throw error
  if (!data.user) throw new Error('Could not start a guest session.')

  return { name }
})

/** One request for the profile and the seat (20261226110100). */
async function seat(joinCode: string, name: string | null): Promise<Seat | null> {
  const { data, error } = await supabase.rpc('seat_me_at_table', {
    p_join_code: joinCode,
    p_display_name: name,
  })

  // PGRST202: this database does not have the function yet. The older calls
  // do the same in three requests.
  if (error?.code === 'PGRST202') {
    const session = await joinSessionByCode(joinCode)
    return session ? { session, joined: false } : null
  }

  if (error) throw error

  const session = parseJoinedSession(data)

  return session ? { session, joined: (data as { joined?: unknown }).joined === true } : null
}

const dependencies: SeatDependencies = {
  getIdentity,
  signInAsGuest,
  // Joining twice gives the same seat, so a lost reply is safe to repeat.
  seat: (joinCode, name) => runWithNetworkRetry(() => seat(joinCode, name)),
  isFinished: async (sessionId) => {
    const { totalEntries, lockedEntries } = await loadSessionLockState(sessionId)
    return totalEntries > 0 && lockedEntries >= totalEntries
  },
  isNetworkError: isLikelyNetworkError,
}

export async function joinTable(joinCode: string, guestName: string | null) {
  const result = await seatAtTable({ joinCode, guestName }, dependencies)

  if (result.status === 'seated') {
    await Promise.all([
      setActiveSessionId(result.session.id),
      setActiveJoinCode(result.session.join_code),
    ])
  }

  return result
}

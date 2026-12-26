import { parseJoinedSession } from './join-session'
import { forgetOpenedGuestSeat, rememberOpenedGuestSeat } from './opened-guest-seat'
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

/** One request for the profile and the seat (20261226104459). */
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

/** Makes this player the one who scores that guest's seat (20261226105154). */
async function openGuestSeat(joinCode: string, guestEntryId: string): Promise<Seat | null> {
  const { data, error } = await supabase.rpc('open_guest_seat', {
    p_join_code: joinCode,
    p_guest_entry_id: guestEntryId,
  })

  if (error) throw error

  const session = parseJoinedSession(data)
  if (!session) return null

  const row = data as {
    has_own_seat?: unknown
    guest: { entry_id: string; profile_id: string | null; name: string }
  }

  return {
    session,
    joined: false,
    guest: {
      entryId: row.guest.entry_id,
      profileId: row.guest.profile_id ?? '',
      name: row.guest.name,
      hasOwnSeat: row.has_own_seat === true,
    },
  }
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

export async function joinTable(
  joinCode: string,
  guestName: string | null,
  guestEntryId: string | null = null
) {
  const result = await seatAtTable(
    { joinCode, guestName, isGuestLink: guestEntryId !== null },
    guestEntryId === null
      ? dependencies
      : {
          ...dependencies,
          seat: (code) => runWithNetworkRetry(() => openGuestSeat(code, guestEntryId)),
        }
  )

  if (result.status === 'seated') {
    const { guest } = result

    await Promise.all([
      // Someone without a seat of their own always comes back to the guest's.
      guest && !guest.hasOwnSeat
        ? rememberOpenedGuestSeat(result.session.id, guest)
        : guest
          ? null
          : forgetOpenedGuestSeat(),
      setActiveSessionId(result.session.id),
      setActiveJoinCode(result.session.join_code),
    ])
  }

  return result
}

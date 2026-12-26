// Joining a table without an account. A signed-out player who scans the table
// code gets an anonymous Supabase session (kept on the device, so a refresh or
// a rescan returns to the same seat), a profile with the name they typed, and
// a seat. Everything external is passed in, so the rules can be tested alone.

import type { JoinedSession } from './join-session'

export const GUEST_NAME_MAX_LENGTH = 24

export type JoinIdentity = {
  /** The name on the account. Only used when its profile has none yet. */
  name: string | null
}

export type Seat = {
  session: JoinedSession
  /** False when this player was at the table already. */
  joined: boolean
  /** The guest whose seat this link opened. */
  guest?: GuestSeat
}

export type GuestSeat = {
  entryId: string
  profileId: string
  name: string
  /** This player also has a seat of their own at the table. */
  hasOwnSeat: boolean
}

export type SeatProblem =
  | 'bad-code'
  | 'not-found'
  | 'finished'
  | 'full'
  | 'offline'
  | 'guests-off'
  | 'busy'
  | 'failed'

export type SeatResult =
  | { status: 'seated'; session: JoinedSession; guest?: GuestSeat }
  | { status: 'needs-name' }
  | { status: 'finished'; session: JoinedSession | null }
  | { status: 'problem'; problem: Exclude<SeatProblem, 'finished'>; message?: string }

export type SeatDependencies = {
  /** The stored session. Throws when it exists but cannot be checked. */
  getIdentity: () => Promise<JoinIdentity | null>
  signInAsGuest: (name: string) => Promise<JoinIdentity>
  /** Makes sure of a profile and a seat. Null when no table has the code. */
  seat: (joinCode: string, name: string | null) => Promise<Seat | null>
  isFinished: (sessionId: string) => Promise<boolean>
  isNetworkError: (error: unknown) => boolean
}

/** Tidies a typed first name. Blank stays blank. */
export function cleanGuestName(raw: string | null | undefined): string {
  return String(raw ?? '')
    .replace(/[\p{Cc}\p{Cf}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, GUEST_NAME_MAX_LENGTH)
    .trim()
}

/** Name for a player who skips the field: "Guest 47", so two differ. */
export function fallbackGuestName(random: () => number = Math.random): string {
  return `Guest ${10 + Math.floor(random() * 90)}`
}

function readError(error: unknown): { code: string; message: string; status: number } {
  const value = (error ?? {}) as { code?: unknown; message?: unknown; status?: unknown }

  return {
    code: typeof value.code === 'string' ? value.code : '',
    message: typeof value.message === 'string' ? value.message : '',
    status: typeof value.status === 'number' ? value.status : 0,
  }
}

export function classifySeatError(
  error: unknown,
  isNetworkError: (error: unknown) => boolean
): SeatProblem {
  const { code, message, status } = readError(error)

  if (
    code === 'anonymous_provider_disabled' ||
    code === 'signup_disabled' ||
    /anonymous sign-?ins are disabled|signups not allowed/i.test(message)
  ) {
    return 'guests-off'
  }

  if (code === 'over_request_rate_limit' || code === 'VSLIM' || status === 429) return 'busy'
  if (code === 'VSFUL') return 'full'
  if (code === 'VSFIN' || /game is (already )?finished/i.test(message)) return 'finished'
  if (isNetworkError(error)) return 'offline'

  return 'failed'
}

/**
 * Seats this device at the table with `joinCode`.
 *
 * `guestName` is null until the player has answered the name step; a
 * signed-out player then gets { status: 'needs-name' } and nothing is created.
 * The stored session is always read first and a guest session is only created
 * when there is none, so a guest never replaces a signed-in account.
 *
 * `isGuestLink` means the link names a guest's seat (see open_guest_seat). The
 * guest has a name already, so nobody is asked for one.
 */
export async function seatAtTable(
  {
    joinCode,
    guestName,
    isGuestLink = false,
  }: { joinCode: string; guestName: string | null; isGuestLink?: boolean },
  deps: SeatDependencies
): Promise<SeatResult> {
  if (!/^[A-Z0-9]{6}$/.test(joinCode)) {
    return { status: 'problem', problem: 'bad-code' }
  }

  try {
    let identity: JoinIdentity | null

    try {
      identity = await deps.getIdentity()
    } catch (error) {
      if (deps.isNetworkError(error)) throw error
      // The stored sign-in was refused. Let the player choose between signing
      // in again and playing as a guest, instead of choosing for them.
      return { status: 'needs-name' }
    }

    if (!identity) {
      if (guestName === null && !isGuestLink) return { status: 'needs-name' }

      identity = await deps.signInAsGuest(cleanGuestName(guestName) || fallbackGuestName())
    }

    const seat = await deps.seat(joinCode, identity.name)

    if (!seat) return { status: 'problem', problem: 'not-found' }

    // A finished game takes no new players, so only someone who was at the
    // table already can land in one. The score screen notices it as well.
    const finished = !seat.joined && (await deps.isFinished(seat.session.id).catch(() => false))

    if (finished) return { status: 'finished', session: seat.session }

    return { status: 'seated', session: seat.session, ...(seat.guest ? { guest: seat.guest } : {}) }
  } catch (error) {
    const problem = classifySeatError(error, deps.isNetworkError)

    if (problem === 'finished') return { status: 'finished', session: null }

    return { status: 'problem', problem, message: readError(error).message || undefined }
  }
}

/**
 * Runs `operation` once at a time: callers that arrive while it is running
 * share its result. Two taps, or a retry during a slow sign-in, must not
 * create two guests.
 */
export function singleFlight<Args extends unknown[], T>(
  operation: (...args: Args) => Promise<T>
): (...args: Args) => Promise<T> {
  let running: Promise<T> | null = null

  return (...args: Args) => {
    if (!running) {
      running = operation(...args).finally(() => {
        running = null
      })
    }

    return running
  }
}

// The table a player was joining when they chose to sign in instead. In
// memory only: it matters for the next minute, not the next visit.
let pendingJoinCode = ''

export function rememberPendingJoinCode(joinCode: string) {
  pendingJoinCode = joinCode
}

export function takePendingJoinCode(): string {
  const joinCode = pendingJoinCode
  pendingJoinCode = ''
  return joinCode
}

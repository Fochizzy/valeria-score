import AsyncStorage from '@react-native-async-storage/async-storage'
import { useSyncExternalStore } from 'react'
import { AppState, Platform } from 'react-native'
import { subscribeToConnectivity } from './connectivity'
import { runWithNetworkRetry } from './network-retry'
import { deliverScore } from './score-delivery'
import {
  createScoreOutbox,
  type OutboxEntry,
  type OutboxSaveInput,
  type OutboxSaveOutcome,
} from './score-outbox'
import { loadMyExistingScore, saveMyScoreCommit } from './scores'
import { doesSessionExist } from './sessions'
import { supabase } from './supabase'

// Long enough for a slow table connection, short enough that Save never looks
// stuck. A request that lands after this is harmless: sending is repeatable.
const SEND_TIMEOUT_MS = 12_000

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Network request timed out')), ms)
    work.then(resolve, reject).finally(() => clearTimeout(timer))
  })
}

/**
 * The signed-in user from this device's own copy of the session, so it works
 * offline and with an expired token. The server still checks every write.
 */
export async function getDeviceUserId(): Promise<string | null> {
  try {
    const storageKey = (supabase.auth as unknown as { storageKey?: string }).storageKey
    const raw = storageKey ? await AsyncStorage.getItem(storageKey) : null
    const stored = raw ? (JSON.parse(raw) as { user?: { id?: string } }) : null
    if (stored?.user?.id) return stored.user.id
  } catch {
    // Fall through to the client.
  }

  const { data } = await supabase.auth.getSession()
  return data.session?.user.id ?? null
}

function send(entry: OutboxEntry) {
  const { seat } = entry

  return withTimeout(
    runWithNetworkRetry(
      () =>
        deliverScore(entry, {
          sessionExists: doesSessionExist,
          loadSeat: async () => {
            const row = await loadMyExistingScore(entry.sessionId, seat)
            return row
              ? {
                  dukeSlug: row.duke_slug,
                  inputs: row.inputs,
                  totalScore: row.score_total,
                  updatedAt: row.updated_at,
                  draftUpdatedAt: row.draft_updated_at,
                  locked: row.game_locked,
                }
              : null
          },
          write: async (_, { editedAt, keepDraft }) => {
            await saveMyScoreCommit(
              entry.sessionId,
              entry.dukeSlug,
              entry.inputs,
              entry.totalScore,
              {
                guestMode: seat.guestMode,
                guestName: seat.guestName,
                guestProfileId: seat.guestProfileId,
                guestEntryId: seat.guestEntryId,
                ownerUserId: seat.addedUserId ?? entry.userId,
                scoredByUserId: seat.addedUserId ? entry.userId : null,
                addedPlayerName: seat.addedPlayerName,
                editedAt,
                keepDraft,
              }
            )
          },
        }),
      { retries: 1 }
    ),
    SEND_TIMEOUT_MS
  )
}

type LockManagerLike = {
  request: <T>(name: string, work: () => Promise<T>) => Promise<T>
}

const webLocks =
  Platform.OS === 'web' && typeof navigator !== 'undefined'
    ? (navigator as unknown as { locks?: LockManagerLike }).locks
    : undefined

export const scoreOutbox = createScoreOutbox({
  storage: AsyncStorage,
  send,
  getUserId: getDeviceUserId,
  withLock: webLocks ? (name, work) => webLocks.request(name, work) : undefined,
})

// The seat's draft key plus the account, so two accounts on one phone never
// replace each other's kept score.
function outboxSeatKey(draftStorageKey: string, userId: string) {
  return `${draftStorageKey}@${userId}`
}

export type SubmitScoreInput = Omit<OutboxSaveInput, 'seatKey' | 'userId'> & {
  draftStorageKey: string
}

/** The one way a score is committed, typed or photographed. */
export async function submitScore({
  draftStorageKey,
  ...input
}: SubmitScoreInput): Promise<OutboxSaveOutcome> {
  const userId = await getDeviceUserId()
  if (!userId) throw new Error('Sign in again to save this score.')

  return scoreOutbox.save({
    ...input,
    userId,
    seatKey: outboxSeatKey(draftStorageKey, userId),
  })
}

/** The seat's score still waiting on this device, if any. */
export async function getKeptScore(draftStorageKey: string) {
  const userId = await getDeviceUserId()
  return userId ? scoreOutbox.get(outboxSeatKey(draftStorageKey, userId)) : null
}

/** Sends kept scores at launch, on reconnect and on return to the app. */
export function startScoreOutbox() {
  void scoreOutbox.wake()

  let wasOnline = true
  const stopConnectivity = subscribeToConnectivity((online) => {
    if (online && !wasOnline) void scoreOutbox.wake()
    wasOnline = online
  })
  const appState = AppState.addEventListener('change', (state) => {
    if (state === 'active') void scoreOutbox.wake()
  })
  // Signing back in makes that account's scores sendable again. Deferred:
  // Supabase must not be called from inside its own auth callback.
  const { data } = supabase.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_IN') setTimeout(() => void scoreOutbox.wake(), 0)
  })

  return () => {
    stopConnectivity()
    appState.remove()
    data.subscription.unsubscribe()
  }
}

const NO_ENTRIES: readonly OutboxEntry[] = []

export function useKeptScores() {
  return useSyncExternalStore(
    scoreOutbox.subscribe,
    scoreOutbox.getSnapshot,
    () => NO_ENTRIES
  )
}

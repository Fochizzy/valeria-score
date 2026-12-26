import type { ScoreInputs } from './scoring.ts'

// Every committed score goes through here. A Save is written to the device
// first and sent second, so closing the app, losing signal or losing the
// server's answer never loses it. It leaves the device only when the server
// has it, or when the player is told why it could not be sent.
//
// No React Native or Supabase imports: lib/score-outbox-client.ts wires the
// real storage, server and connectivity in.

export type OutboxSeatOptions = {
  guestMode: boolean
  guestName: string | null
  guestProfileId: string | null
  guestEntryId: string | null
  addedUserId: string | null
  addedPlayerName: string | null
}

export type OutboxBlockReason =
  /** The host finished the game first. The locked result stands. */
  | 'finished'
  /** The game was deleted. */
  | 'session_gone'
  /** A later edit of this seat is already on the server. */
  | 'newer_saved'
  /** The server refused the score and retrying will not help. */
  | 'rejected'

export type OutboxEntry = {
  id: string
  /** One pending score per seat; the seat's draft storage key. */
  seatKey: string
  /** The signed-in user who saved it. Only that user's session may send it. */
  userId: string
  sessionId: string
  joinCode: string
  dukeSlug: string
  dukeName: string
  inputs: ScoreInputs
  totalScore: number
  seat: OutboxSeatOptions
  /** When the player tapped Save. Also the updated_at the server row gets. */
  editedAt: string
  attempts: number
  blocked: OutboxBlockReason | null
  blockedMessage: string | null
}

export type OutboxSaveInput = Omit<
  OutboxEntry,
  'id' | 'editedAt' | 'attempts' | 'blocked' | 'blockedMessage'
> & {
  /** updated_at of the score this edit started from, when known. */
  baseUpdatedAt?: string | null
}

export type OutboxSendResult =
  | { type: 'saved'; updatedAt: string }
  | { type: 'blocked'; reason: OutboxBlockReason; message?: string | null }

export type OutboxSaveOutcome =
  | { type: 'saved'; updatedAt: string }
  | { type: 'queued'; stored: boolean }
  | { type: 'blocked'; reason: OutboxBlockReason; message: string | null }

export type OutboxStorage = {
  getItem: (key: string) => Promise<string | null>
  setItem: (key: string, value: string) => Promise<void>
  removeItem: (key: string) => Promise<void>
  getAllKeys: () => Promise<readonly string[]>
}

export type ScoreOutboxDeps = {
  storage: OutboxStorage
  /**
   * Writes the score. Must be safe to repeat. Resolves 'blocked' for a final
   * answer and throws for anything worth retrying.
   */
  send: (entry: OutboxEntry) => Promise<OutboxSendResult>
  getUserId: () => Promise<string | null>
  now?: () => number
  newId?: () => string
  /** Runs `work` while no other tab of this app does. */
  withLock?: <T>(name: string, work: () => Promise<T>) => Promise<T>
  setTimer?: (work: () => void, ms: number) => unknown
  clearTimer?: (timer: unknown) => void
}

const STORAGE_PREFIX = 'score-outbox/v1:'
const RETRY_DELAYS_MS = [2_000, 5_000, 15_000, 30_000]
const RETRY_MAX_DELAY_MS = 60_000

export function outboxRetryDelayMs(attempt: number) {
  return RETRY_DELAYS_MS[Math.max(0, attempt)] ?? RETRY_MAX_DELAY_MS
}

export function outboxStorageKey(seatKey: string) {
  return `${STORAGE_PREFIX}${seatKey}`
}

export function parseOutboxEntry(raw: string | null): OutboxEntry | null {
  if (!raw) return null

  try {
    const value = JSON.parse(raw) as Partial<OutboxEntry> | null
    if (
      !value?.id ||
      !value.seatKey ||
      !value.sessionId ||
      !value.dukeSlug ||
      !value.inputs ||
      !value.seat ||
      !value.userId ||
      !Number.isFinite(Date.parse(value.editedAt ?? ''))
    ) {
      return null
    }

    return {
      ...(value as OutboxEntry),
      joinCode: value.joinCode ?? '',
      attempts: Number(value.attempts) || 0,
      blocked: value.blocked ?? null,
      blockedMessage: value.blockedMessage ?? null,
    }
  } catch {
    return null
  }
}

/**
 * The time a Save counts as made. Never earlier than the score it edits: a
 * phone with a slow clock would otherwise lose to the version it is changing.
 */
export function resolveEditedAt(nowMs: number, ...earlier: (string | null | undefined)[]) {
  const floor = earlier.reduce((latest, value) => {
    const time = Date.parse(value ?? '')
    return Number.isFinite(time) ? Math.max(latest, time + 1) : latest
  }, 0)

  return new Date(Math.max(nowMs, floor)).toISOString()
}

function defaultId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
}

export function createScoreOutbox(deps: ScoreOutboxDeps) {
  const now = deps.now ?? Date.now
  const newId = deps.newId ?? defaultId
  const setTimer = deps.setTimer ?? ((work, ms) => setTimeout(work, ms))
  const clearTimer =
    deps.clearTimer ?? ((timer) => clearTimeout(timer as ReturnType<typeof setTimeout>))

  // Entries this run knows about. Covers a device that refuses to store them:
  // they still get sent for as long as the app stays open.
  const memory = new Map<string, OutboxEntry>()
  const unstored = new Set<string>()
  const listeners = new Set<() => void>()
  let queue: Promise<unknown> = Promise.resolve()
  let snapshot: readonly OutboxEntry[] = []
  let timer: unknown = null
  let round = 0

  function publish() {
    snapshot = [...memory.values()]
    listeners.forEach((listener) => listener())
  }

  // One thing at a time in this tab, and one tab at a time.
  function exclusive<T>(work: () => Promise<T>): Promise<T> {
    const run = queue.then(() =>
      deps.withLock ? deps.withLock('score-outbox', work) : work()
    )
    queue = run.catch(() => {})
    return run
  }

  async function persist(entry: OutboxEntry) {
    memory.set(entry.seatKey, entry)
    try {
      await deps.storage.setItem(outboxStorageKey(entry.seatKey), JSON.stringify(entry))
      unstored.delete(entry.seatKey)
      return true
    } catch (error) {
      unstored.add(entry.seatKey)
      console.warn('Could not store a score on this device.', error)
      return false
    }
  }

  /**
   * Records what happened to a send, unless the player saved the seat again
   * while it ran. The older entry must never overwrite the newer one.
   */
  async function update(entry: OutboxEntry, changes: Partial<OutboxEntry>) {
    if (memory.get(entry.seatKey)?.id !== entry.id) return true
    try {
      const stored = parseOutboxEntry(
        await deps.storage.getItem(outboxStorageKey(entry.seatKey))
      )
      if (stored && stored.id !== entry.id && stored.editedAt > entry.editedAt) {
        memory.set(entry.seatKey, stored)
        return true
      }
    } catch {
      // Unreadable storage: fall through and try to write.
    }
    if (memory.get(entry.seatKey)?.id !== entry.id) return true
    return persist({ ...entry, ...changes })
  }

  /** Removes an entry unless it has been replaced with a newer Save. */
  async function forget(entry: OutboxEntry) {
    if (memory.get(entry.seatKey)?.id === entry.id) {
      memory.delete(entry.seatKey)
      unstored.delete(entry.seatKey)
    }

    try {
      const key = outboxStorageKey(entry.seatKey)
      const stored = parseOutboxEntry(await deps.storage.getItem(key))
      if (!stored || stored.id === entry.id) {
        await deps.storage.removeItem(key)
      } else if (!memory.has(entry.seatKey)) {
        memory.set(entry.seatKey, stored)
      }
    } catch (error) {
      // It will be sent again later. Sending is repeatable, so that is safe.
      console.warn('Could not clear a sent score from this device.', error)
    }
  }

  /** Brings memory in line with the device, which other tabs also write. */
  async function reload() {
    let keys: string[]
    try {
      keys = (await deps.storage.getAllKeys()).filter((key) => key.startsWith(STORAGE_PREFIX))
    } catch (error) {
      console.warn('Could not read the scores kept on this device.', error)
      return
    }

    const found = new Set<string>()
    for (const key of keys) {
      const seatKey = key.slice(STORAGE_PREFIX.length)
      try {
        const entry = parseOutboxEntry(await deps.storage.getItem(key))
        if (!entry) continue
        found.add(seatKey)
        const known = memory.get(seatKey)
        if (!unstored.has(seatKey) || !known || known.editedAt < entry.editedAt) {
          memory.set(seatKey, entry)
        }
      } catch (error) {
        found.add(seatKey)
        console.warn('Could not read a score kept on this device.', error)
      }
    }

    for (const seatKey of [...memory.keys()]) {
      // Gone from the device: another tab sent it.
      if (!found.has(seatKey) && !unstored.has(seatKey)) memory.delete(seatKey)
    }
  }

  async function attempt(entry: OutboxEntry): Promise<OutboxSaveOutcome> {
    try {
      const result = await deps.send(entry)

      if (result.type === 'saved') {
        await forget(entry)
        return result
      }

      const message = result.message ?? null
      await update(entry, { blocked: result.reason, blockedMessage: message })
      return { type: 'blocked', reason: result.reason, message }
    } catch (error) {
      console.warn('Score not sent yet; it stays on this device.', error)
      const stored = await update(entry, { attempts: entry.attempts + 1 })
      return { type: 'queued', stored }
    }
  }

  function schedule() {
    if (timer !== null) {
      clearTimer(timer)
      timer = null
    }
    if (![...memory.values()].some((entry) => !entry.blocked)) {
      round = 0
      return
    }
    timer = setTimer(() => {
      timer = null
      round += 1
      void flush()
    }, outboxRetryDelayMs(round))
  }

  async function flush() {
    await exclusive(async () => {
      await reload()
      const waiting = [...memory.values()].filter((entry) => !entry.blocked)
      if (waiting.length > 0) {
        let userId: string | null = null
        try {
          userId = await deps.getUserId()
        } catch {
          // Treated as signed out: nothing is sent and nothing is lost.
        }
        for (const entry of waiting) {
          if (!userId || entry.userId !== userId) continue
          await attempt(entry)
        }
      }
    }).catch((error) => console.warn('Could not send the scores kept on this device.', error))

    publish()
    schedule()
  }

  return {
    /** Stores the score, then tries to send it. Never throws. */
    async save({ baseUpdatedAt, ...input }: OutboxSaveInput): Promise<OutboxSaveOutcome> {
      // Stored before waiting for the lock: a send in progress may be stuck on
      // a dead connection, and the app can be closed at any moment.
      const entry: OutboxEntry = {
        ...input,
        id: newId(),
        editedAt: resolveEditedAt(
          now(),
          baseUpdatedAt,
          memory.get(input.seatKey)?.editedAt
        ),
        attempts: 0,
        blocked: null,
        blockedMessage: null,
      }
      let stored = await persist(entry)
      publish()

      try {
        return await exclusive(async () => {
          const current = memory.get(entry.seatKey)
          if (current && current.id !== entry.id && current.editedAt >= entry.editedAt) {
            // A later Save of this seat replaced this one while it waited.
            return { type: 'queued', stored: true }
          }
          // An older send that was still running may have rewritten the slot.
          if (current?.id !== entry.id) stored = await persist(entry)
          return attempt(entry)
        })
      } catch (error) {
        console.warn('Score not sent yet; it stays on this device.', error)
        return { type: 'queued', stored }
      } finally {
        publish()
        round = 0
        schedule()
      }
    },

    flush,

    /** Try now: the connection is back, or the app was opened. */
    wake() {
      round = 0
      return flush()
    },

    /** Send a refused score again, e.g. after the host reopened the game. */
    async retry(seatKey: string) {
      const entry = memory.get(seatKey)
      if (entry) {
        await persist({
          ...entry,
          blocked: null,
          blockedMessage: null,
          // The player chose this version over the one on the server.
          editedAt: resolveEditedAt(now(), entry.editedAt),
        })
      }
      round = 0
      await flush()
    },

    /** The player has read why it was not sent and lets it go. */
    async discard(seatKey: string) {
      const entry = memory.get(seatKey)
      if (entry) await forget(entry)
      publish()
      schedule()
    },

    async get(seatKey: string): Promise<OutboxEntry | null> {
      const known = memory.get(seatKey)
      if (known) return known
      try {
        return parseOutboxEntry(await deps.storage.getItem(outboxStorageKey(seatKey)))
      } catch {
        return null
      }
    },

    getSnapshot: () => snapshot,

    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}

export type ScoreOutbox = ReturnType<typeof createScoreOutbox>

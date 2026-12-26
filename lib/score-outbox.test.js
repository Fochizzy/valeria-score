import assert from 'node:assert/strict'
import test from 'node:test'
import { SCORE_NOT_SAVED_MESSAGE } from './score-commit.ts'
import { deliverScore, describeOutboxEntry } from './score-delivery.ts'
import {
  createScoreOutbox,
  outboxRetryDelayMs,
  outboxStorageKey,
  parseOutboxEntry,
} from './score-outbox.ts'
import { createEmptyInputs } from './scoring.ts'

const SEAT = 'score-draft:game:player'
const START = Date.parse('2026-12-26T12:00:00.000Z')
const iso = (offset) => new Date(START + offset).toISOString()

// The device's storage outlives an "app" (one createScoreOutbox call).
function createDevice() {
  const data = new Map()
  const device = {
    data,
    full: false,
    storage: {
      getItem: async (key) => data.get(key) ?? null,
      setItem: async (key, value) => {
        if (device.full) throw new Error('QuotaExceededError')
        data.set(key, value)
      },
      removeItem: async (key) => void data.delete(key),
      getAllKeys: async () => [...data.keys()],
    },
    stored: (seatKey = SEAT) => parseOutboxEntry(data.get(outboxStorageKey(seatKey)) ?? null),
  }
  return device
}

// One seat row with the same rules as session_scores: locked rows refuse
// writes, and a write never replaces a later updated_at.
function createServer() {
  const server = {
    row: null,
    writes: 0,
    online: true,
    exists: true,
    loseNextAnswer: false,
    beforeWrite: null,
    seat(changes) {
      server.row = {
        dukeSlug: null,
        inputs: createEmptyInputs(),
        totalScore: null,
        updatedAt: iso(-60_000),
        draftUpdatedAt: null,
        locked: false,
        ...changes,
      }
    },
    deps: {
      loadSeat: async () => {
        if (!server.online) throw new TypeError('Failed to fetch')
        return server.row ? structuredClone(server.row) : null
      },
      sessionExists: async () => server.exists,
      write: async (entry, { editedAt, keepDraft }) => {
        await server.beforeWrite?.()
        if (!server.online) throw new TypeError('Failed to fetch')
        if (!server.exists) throw Object.assign(new Error('fk'), { code: '23503' })
        if (server.row?.locked) {
          throw Object.assign(new Error('This game is finished.'), { code: 'VSFIN' })
        }
        if (server.row && Date.parse(server.row.updatedAt) > Date.parse(editedAt)) {
          throw new Error(SCORE_NOT_SAVED_MESSAGE)
        }
        server.writes += 1
        server.row = {
          dukeSlug: entry.dukeSlug,
          inputs: entry.inputs,
          totalScore: entry.totalScore,
          updatedAt: editedAt,
          draftUpdatedAt: keepDraft ? server.row?.draftUpdatedAt ?? null : null,
          locked: false,
        }
        if (server.loseNextAnswer) {
          server.loseNextAnswer = false
          throw new TypeError('Network request failed')
        }
      },
    },
  }
  return server
}

function openApp(device, server, options = {}) {
  const clock = options.clock ?? { now: START }
  const timers = []
  const outbox = createScoreOutbox({
    storage: device.storage,
    send: options.send ?? ((entry) => deliverScore(entry, server.deps)),
    getUserId: async () => options.userId ?? 'ana',
    now: () => clock.now,
    withLock: options.withLock,
    setTimer: (work, ms) => {
      timers.push({ work, ms })
      return timers.length
    },
    clearTimer: () => {},
  })
  return { outbox, clock, timers }
}

function score(total, changes = {}) {
  return {
    seatKey: SEAT,
    userId: 'ana',
    sessionId: 'game',
    joinCode: 'ABC',
    dukeSlug: 'mulholland_the_brave',
    dukeName: 'Mulholland',
    inputs: { ...createEmptyInputs(), vp: total },
    totalScore: total,
    seat: {
      guestMode: false,
      guestName: null,
      guestProfileId: null,
      guestEntryId: null,
      addedUserId: null,
      addedPlayerName: null,
    },
    ...changes,
  }
}

test('an online save reaches the server and leaves nothing behind', async () => {
  const device = createDevice()
  const server = createServer()
  server.seat()
  const { outbox } = openApp(device, server)

  assert.equal((await outbox.save(score(31))).type, 'saved')
  assert.equal(server.row.totalScore, 31)
  assert.equal(device.data.size, 0)
  assert.deepEqual(outbox.getSnapshot(), [])
})

test('an offline save is kept and sent once the connection is back', async () => {
  const device = createDevice()
  const server = createServer()
  server.seat()
  server.online = false
  const { outbox, timers } = openApp(device, server)

  assert.deepEqual(await outbox.save(score(31)), { type: 'queued', stored: true })
  assert.equal(device.stored().totalScore, 31)
  assert.equal(timers.at(-1).ms, outboxRetryDelayMs(0))

  server.online = true
  await outbox.wake()
  assert.equal(server.row.totalScore, 31)
  assert.equal(device.data.size, 0)
})

test('app killed mid-save: the next start sends it', async () => {
  const device = createDevice()
  const server = createServer()
  server.seat()
  const killed = openApp(device, server, { send: () => new Promise(() => {}) })
  void killed.outbox.save(score(31))
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(device.stored().totalScore, 31)

  await openApp(device, server).outbox.wake()
  assert.equal(server.row.totalScore, 31)
  assert.equal(device.data.size, 0)
})

test('answer lost after the server wrote: the retry writes nothing twice', async () => {
  const device = createDevice()
  const server = createServer()
  server.seat()
  server.loseNextAnswer = true
  const { outbox } = openApp(device, server)

  assert.equal((await outbox.save(score(31))).type, 'queued')
  assert.equal(server.writes, 1)
  await outbox.wake()
  assert.equal(server.writes, 1)
  assert.equal(device.data.size, 0)
})

test('answer lost, then the host finished: it still counts as saved', async () => {
  const device = createDevice()
  const server = createServer()
  server.seat()
  server.loseNextAnswer = true
  const { outbox } = openApp(device, server)
  await outbox.save(score(31))
  server.row.locked = true

  await outbox.wake()
  assert.deepEqual(outbox.getSnapshot(), [])
})

test('game finished before the score arrived: kept, explained, and sendable after a reopen', async () => {
  const device = createDevice()
  const server = createServer()
  server.seat()
  server.online = false
  const { outbox } = openApp(device, server)
  await outbox.save(score(31))

  server.online = true
  server.row.locked = true
  await outbox.wake()
  const [entry] = outbox.getSnapshot()
  assert.equal(entry.blocked, 'finished')
  assert.match(describeOutboxEntry(entry).body, /31/)
  assert.equal(device.stored().blocked, 'finished')
  assert.equal(server.row.totalScore, null)

  server.row.locked = false
  await outbox.retry(SEAT)
  assert.equal(server.row.totalScore, 31)
  assert.equal(device.data.size, 0)
})

test('host finishes between the check and the write', async () => {
  const device = createDevice()
  const server = createServer()
  server.seat()
  server.beforeWrite = () => {
    server.row.locked = true
  }
  const outcome = await openApp(device, server).outbox.save(score(31))
  assert.equal(outcome.reason, 'finished')
  assert.equal(device.stored().totalScore, 31)
})

test('a newer edit from another device beats an older queued one', async () => {
  const device = createDevice()
  const server = createServer()
  server.seat()
  server.online = false
  const { outbox } = openApp(device, server)
  await outbox.save(score(31))

  server.online = true
  server.seat({ dukeSlug: 'mulholland_the_brave', totalScore: 40, updatedAt: iso(5_000) })
  await outbox.wake()
  assert.equal(server.row.totalScore, 40)
  assert.equal(outbox.getSnapshot()[0].blocked, 'newer_saved')
})

test('a newer edit that lands between the check and the write also wins', async () => {
  const device = createDevice()
  const server = createServer()
  server.seat()
  server.beforeWrite = () => {
    server.seat({ dukeSlug: 'mulholland_the_brave', totalScore: 40, updatedAt: iso(5_000) })
  }
  const outcome = await openApp(device, server).outbox.save(score(31))
  assert.equal(outcome.reason, 'newer_saved')
  assert.equal(server.row.totalScore, 40)
})

test('choosing the kept score over the newer one sends it', async () => {
  const device = createDevice()
  const server = createServer()
  server.seat({ dukeSlug: 'mulholland_the_brave', totalScore: 40, updatedAt: iso(5_000) })
  const { outbox, clock } = openApp(device, server)
  await outbox.save(score(31))
  clock.now = START + 10_000
  await outbox.retry(SEAT)
  assert.equal(server.row.totalScore, 31)
})

test('a phone with a slow clock can still edit the score it loaded', async () => {
  const device = createDevice()
  const server = createServer()
  const serverTime = iso(3_600_000)
  server.seat({ dukeSlug: 'mulholland_the_brave', totalScore: 20, updatedAt: serverTime })
  const outcome = await openApp(device, server).outbox.save({
    ...score(31),
    baseUpdatedAt: serverTime,
  })
  assert.equal(outcome.type, 'saved')
  assert.equal(server.row.totalScore, 31)
})

test('an unscored seat stamped by the server never blocks a slow phone', async () => {
  const device = createDevice()
  const server = createServer()
  server.seat({ updatedAt: iso(3_600_000) })
  assert.equal((await openApp(device, server).outbox.save(score(31))).type, 'saved')
})

test('a second offline save replaces the first', async () => {
  const device = createDevice()
  const server = createServer()
  server.seat()
  server.online = false
  const { outbox } = openApp(device, server)
  await outbox.save(score(31))
  await outbox.save(score(35))
  assert.equal(outbox.getSnapshot().length, 1)
  server.online = true
  await outbox.wake()
  assert.equal(server.row.totalScore, 35)
  assert.equal(server.writes, 1)
})

test('an older send that fails late does not overwrite a newer save', async () => {
  const device = createDevice()
  const server = createServer()
  server.seat()
  let failFirst
  let calls = 0
  const { outbox } = openApp(device, server, {
    send: (entry) => {
      calls += 1
      return calls === 1
        ? new Promise((_, reject) => {
            failFirst = () => reject(new TypeError('Failed to fetch'))
          })
        : deliverScore(entry, server.deps)
    },
  })
  const first = outbox.save(score(31))
  await new Promise((resolve) => setImmediate(resolve))
  const second = outbox.save(score(35))
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(device.stored().totalScore, 35)
  failFirst()
  await Promise.all([first, second])
  assert.equal(server.row.totalScore, 35)
  assert.equal(device.data.size, 0)
})

test('two tabs: the later save wins and both end up empty', async () => {
  const device = createDevice()
  const server = createServer()
  server.seat()
  server.online = false
  let lock = Promise.resolve()
  const withLock = (_name, work) => {
    const run = lock.then(work)
    lock = run.catch(() => {})
    return run
  }
  const clock = { now: START }
  const one = openApp(device, server, { withLock, clock })
  const two = openApp(device, server, { withLock, clock })
  await one.outbox.save(score(31))
  clock.now += 1_000
  await two.outbox.save(score(35))

  server.online = true
  await Promise.all([one.outbox.wake(), two.outbox.wake()])
  assert.equal(server.row.totalScore, 35)
  assert.equal(server.writes, 1)
  assert.equal(device.data.size, 0)
  assert.deepEqual(one.outbox.getSnapshot(), [])
  assert.deepEqual(two.outbox.getSnapshot(), [])
})

test('two tabs without a shared lock still settle on the later save', async () => {
  const device = createDevice()
  const server = createServer()
  server.seat()
  const clock = { now: START }
  const one = openApp(device, server, { clock })
  const two = openApp(device, server, { clock })
  server.online = false
  await one.outbox.save(score(31))
  clock.now += 1_000
  server.online = true
  await Promise.all([two.outbox.save(score(35)), one.outbox.wake()])
  await one.outbox.wake()
  assert.equal(server.row.totalScore, 35)
  assert.equal(device.data.size, 0)
})

test('storage full: an online save still works', async () => {
  const device = createDevice()
  device.full = true
  const server = createServer()
  server.seat()
  assert.equal((await openApp(device, server).outbox.save(score(31))).type, 'saved')
})

test('storage full and offline: says it is not stored, and sends while the app is open', async () => {
  const device = createDevice()
  device.full = true
  const server = createServer()
  server.seat()
  server.online = false
  const { outbox } = openApp(device, server)
  assert.deepEqual(await outbox.save(score(31)), { type: 'queued', stored: false })
  await outbox.wake()
  assert.equal(outbox.getSnapshot().length, 1)
  server.online = true
  await outbox.wake()
  assert.equal(server.row.totalScore, 31)
})

test("another account's kept score is not sent, and not lost", async () => {
  const device = createDevice()
  const server = createServer()
  server.seat()
  server.online = false
  await openApp(device, server).outbox.save(score(31))
  server.online = true
  await openApp(device, server, { userId: 'ben' }).outbox.wake()
  assert.equal(server.row.totalScore, null)
  assert.equal(device.stored().totalScore, 31)
  await openApp(device, server).outbox.wake()
  assert.equal(server.row.totalScore, 31)
})

test('a deleted game and a refused score stop retrying and say why', async () => {
  const device = createDevice()
  const server = createServer()
  server.exists = false
  const { outbox } = openApp(device, server)
  assert.equal((await outbox.save(score(31))).reason, 'session_gone')
  await outbox.discard(SEAT)
  assert.equal(device.data.size, 0)

  const refused = openApp(device, server, {
    send: (entry) =>
      deliverScore(entry, {
        ...server.deps,
        sessionExists: async () => true,
        write: async () => {
          throw Object.assign(new Error('whole numbers only'), { code: '22023' })
        },
      }),
  })
  const outcome = await refused.outbox.save(score(31))
  assert.equal(outcome.reason, 'rejected')
  assert.equal(outcome.message, 'whole numbers only')
})

test('a newer server draft survives an older kept score', async () => {
  const device = createDevice()
  const server = createServer()
  server.seat({ draftUpdatedAt: iso(9_000) })
  await openApp(device, server).outbox.save(score(31))
  assert.equal(server.row.draftUpdatedAt, iso(9_000))
})

test('damaged entries on the device are ignored', async () => {
  const device = createDevice()
  device.data.set(outboxStorageKey(SEAT), '{"id":')
  const { outbox } = openApp(device, createServer())
  await outbox.wake()
  assert.deepEqual(outbox.getSnapshot(), [])
})

test('retries slow down to once a minute', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 50].map(outboxRetryDelayMs), [
    2_000, 5_000, 15_000, 30_000, 60_000, 60_000,
  ])
})

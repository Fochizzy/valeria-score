import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, describe, test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import pg from 'pg'
import { replayScoreMigrations } from './replay-score-migrations.js'

const connectionString = process.env.SCORE_RACE_DATABASE_URL
const HOST_ID = '00000000-0000-4000-8000-000000000001'
const PLAYER_ID = '00000000-0000-4000-8000-000000000002'
const ADDED_PLAYER_ID = '00000000-0000-4000-8000-000000000003'
const ADDED_PLAYER_PASSWORD = 'fixture-password'
const LOCK_OBSERVATION_TIMEOUT = 5_000

describe('first-time seat inserts and game finalization', {
  skip: !connectionString && 'Set SCORE_RACE_DATABASE_URL to an empty, disposable PostgreSQL database',
}, () => {
  let observer
  let gameNumber = 0

  function connect() {
    return new pg.Client({ connectionString, connectionTimeoutMillis: 5_000 })
  }

  before(async () => {
    observer = connect()
    await observer.connect()
    const { rows: [{ empty }] } = await observer.query(`
      select to_regnamespace('auth') is null and to_regclass('public.game_sessions') is null as empty
    `)
    assert.ok(empty, 'The score race test requires an empty, disposable PostgreSQL database')

    await replayScoreMigrations(
      (sql) => observer.query(sql),
      async (sql) => {
        await observer.query('begin')
        try {
          await observer.query(sql)
          await observer.query('commit')
        } catch (error) {
          await observer.query('rollback')
          throw error
        }
      },
    )
    await observer.query('insert into auth.users (id) values ($1), ($2)', [HOST_ID, PLAYER_ID])
    await observer.query(`
      insert into auth.users (id, encrypted_password)
      values ($1, extensions.crypt($2, extensions.gen_salt('bf', 4)))
    `, [ADDED_PLAYER_ID, ADDED_PLAYER_PASSWORD])
  })

  after(() => observer?.end())

  async function beginAs(client, userId) {
    await client.query(`
      begin isolation level read committed;
      set local statement_timeout = '15s';
      set local lock_timeout = '12s';
      set local role authenticated;
    `)
    await client.query(`
      select set_config('request.jwt.claims', $1, true),
             set_config('request.jwt.claim.sub', $2, true)
    `, [JSON.stringify({ sub: userId, role: 'authenticated' }), userId])
  }

  async function withTwoTransactions(firstUser, secondUser, run) {
    const first = connect()
    const second = connect()
    try {
      await Promise.all([first.connect(), second.connect()])
      await Promise.all([beginAs(first, firstUser), beginAs(second, secondUser)])
      await run(first, second)
    } finally {
      // Ending a connection rolls back any remaining transaction and releases its locks.
      await Promise.all([first.end(), second.end()])
    }
  }

  async function waitForLock(waiter, blocker, pending) {
    let completed = false
    pending.then(() => { completed = true }, () => { completed = true })
    const deadline = Date.now() + LOCK_OBSERVATION_TIMEOUT
    while (Date.now() < deadline) {
      const { rows: [{ blocked }] } = await observer.query(
        'select $2::integer = any(pg_blocking_pids($1)) as blocked',
        [waiter.processID, blocker.processID],
      )
      if (blocked) return
      assert.equal(completed, false, 'The second operation completed before the first transaction committed')
      await delay(20)
    }
    assert.fail('PostgreSQL did not report the second operation waiting for the first transaction')
  }

  async function insertSeat(client, sessionId, userId, total, guestEntryId = null) {
    const { rows: [{ id }] } = await client.query(`
      insert into public.session_scores
        (session_id, owner_user_id, scored_by_user_id, duke_slug, inputs, score_total, confirmed_revision, guest_entry_id)
      values ($1, $2, $2, 'waybright_the_wise', jsonb_build_object('vp', $3::integer), $3, 1, $4)
      returning id
    `, [sessionId, userId, total, guestEntryId])
    return id
  }

  async function createGame(hostTotal, playerTotal) {
    const joinCode = `RACE${String(++gameNumber).padStart(2, '0')}`
    const { rows: [{ id }] } = await observer.query(`
      insert into public.game_sessions (created_by, join_code, expected_player_count)
      values ($1, $2, 2)
      returning id
    `, [HOST_ID, joinCode])
    await observer.query(`
      insert into public.session_players (session_id, user_id)
      values ($1, $2), ($1, $3)
    `, [id, HOST_ID, PLAYER_ID])
    const hostSeat = await insertSeat(observer, id, HOST_ID, hostTotal)
    const playerSeat = playerTotal == null ? null : await insertSeat(observer, id, PLAYER_ID, playerTotal)
    return { id, hostSeat, playerSeat }
  }

  function finishGame(client, gameId, tiebreak) {
    return tiebreak
      ? client.query('select public.finish_game_with_tiebreak($1, $2::uuid[])', [gameId, tiebreak])
      : client.query('select public.finish_game($1)', [gameId])
  }

  function addRegisteredSeat(client, gameId) {
    return client.query('select public.add_player_to_session_verified($1, $2, $3) as seat',
      [gameId, ADDED_PLAYER_ID, ADDED_PLAYER_PASSWORD])
  }

  // uncountedSeatIds: seats the finish keeps out of stats, such as a guest
  // entry with no guest profile (20261210094612).
  async function assertPlacements(sessionId, seatIds, uncountedSeatIds = []) {
    const { rows } = await observer.query(`
      select id, game_locked, included_in_stats, placement, is_winner
      from public.session_scores
      where session_id = $1
      order by placement
    `, [sessionId])
    assert.deepEqual(rows, seatIds.map((id, index) => ({
      id,
      game_locked: true,
      included_in_stats: !uncountedSeatIds.includes(id),
      placement: index + 1,
      is_winner: index === 0,
    })))
  }

  for (const tie of [false, true]) {
    const mode = tie ? 'tiebreak' : 'regular finish'
    test(`${mode} commits first and rejects a concurrent guest's first save`, async () => {
      const game = await createGame(55, tie ? 55 : 40)
      const placements = tie ? [game.playerSeat, game.hostSeat] : [game.hostSeat, game.playerSeat]

      await withTwoTransactions(HOST_ID, HOST_ID, async (finalizer, writer) => {
        await finishGame(finalizer, game.id, tie ? placements : null)
        const pending = insertSeat(writer, game.id, HOST_ID, 15, randomUUID())
        await waitForLock(writer, finalizer, pending)
        await finalizer.query('commit')
        await assert.rejects(pending, { code: 'VSFIN' })
      })

      await assertPlacements(game.id, placements)
    })
  }

  test('a player’s first save commits first and is included by the waiting finalizer', async () => {
    const game = await createGame(55)

    await withTwoTransactions(PLAYER_ID, HOST_ID, async (writer, finalizer) => {
      const playerSeat = await insertSeat(writer, game.id, PLAYER_ID, 40)
      const pending = finishGame(finalizer, game.id)
      await waitForLock(finalizer, writer, pending)
      await writer.query('commit')
      await pending
      await finalizer.query('commit')

      await assertPlacements(game.id, [game.hostSeat, playerSeat])
    })
  })

  test('a tied guest’s first save commits first and invalidates a stale tiebreak order', async () => {
    const game = await createGame(55, 55)
    const oldOrder = [game.playerSeat, game.hostSeat]

    await withTwoTransactions(HOST_ID, HOST_ID, async (writer, finalizer) => {
      const guestSeat = await insertSeat(writer, game.id, HOST_ID, 55, randomUUID())
      const pending = finishGame(finalizer, game.id, oldOrder)
      await waitForLock(finalizer, writer, pending)
      await writer.query('commit')
      await assert.rejects(pending, /Submitted ids must match the current tied top scorers/)
      await finalizer.query('rollback')

      const newOrder = [...oldOrder, guestSeat]
      await beginAs(finalizer, HOST_ID)
      await finishGame(finalizer, game.id, newOrder)
      await finalizer.query('commit')
      // The guest has an entry id but no guest profile: placed, not counted.
      await assertPlacements(game.id, newOrder, [guestSeat])
    })
  })

  test('an unscored registered seat commits first and stops the waiting finalizer', async () => {
    const game = await createGame(55, 40)

    await withTwoTransactions(HOST_ID, HOST_ID, async (writer, finalizer) => {
      const { rows: [{ seat }] } = await addRegisteredSeat(writer, game.id)
      const pending = finishGame(finalizer, game.id)
      await waitForLock(finalizer, writer, pending)
      await writer.query('commit')
      await assert.rejects(pending, /Every player must save a score before finishing the game/)

      const { rows } = await observer.query(`
        select id, game_locked, included_in_stats, placement
        from public.session_scores where session_id = $1
      `, [game.id])
      assert.deepEqual(new Set(rows.map((row) => row.id)), new Set([game.hostSeat, game.playerSeat, seat.score_id]))
      for (const row of rows) {
        assert.deepEqual(row, { id: row.id, game_locked: false, included_in_stats: false, placement: null })
      }
    })
  })

  test('a finish that commits first rejects concurrent registered seat creation', async () => {
    const game = await createGame(55, 40)

    await withTwoTransactions(HOST_ID, HOST_ID, async (finalizer, writer) => {
      await finishGame(finalizer, game.id)
      const pending = addRegisteredSeat(writer, game.id)
      await waitForLock(writer, finalizer, pending)
      await finalizer.query('commit')
      await assert.rejects(pending, { code: 'VSFIN' })
    })

    await assertPlacements(game.id, [game.hostSeat, game.playerSeat])
  })

  // Joining takes the same lock (20261226104459).
  async function newPerson() {
    const id = randomUUID()
    await observer.query('insert into auth.users (id, is_anonymous) values ($1, true)', [id])
    return id
  }

  function join(client, gameId, code) {
    return client.query('select public.seat_me_at_table($1, $2) as seat',
      [code ?? `RACE${String(gameNumber).padStart(2, '0')}`, 'Sam'])
  }

  async function seatCount(gameId) {
    const { rows: [{ seats }] } = await observer.query(
      'select count(*)::int as seats from public.session_players where session_id = $1', [gameId])
    return seats
  }

  test('two people cannot take the last seat', async () => {
    const game = await createGame(55, 40)
    for (let index = 0; index < 2; index += 1) {
      await observer.query('insert into public.session_players (session_id, user_id) values ($1, $2)',
        [game.id, await newPerson()])
    }

    await withTwoTransactions(await newPerson(), await newPerson(), async (first, second) => {
      await join(first, game.id)
      const pending = join(second, game.id)
      await waitForLock(second, first, pending)
      await first.query('commit')
      await assert.rejects(pending, { code: 'VSFUL' })
    })
    assert.equal(await seatCount(game.id), 5)
  })

  test('the same person joining twice at once gets one seat', async () => {
    const game = await createGame(55, 40)
    const person = await newPerson()
    await withTwoTransactions(person, person, async (first, second) => {
      await join(first, game.id)
      const pending = join(second, game.id)
      await waitForLock(second, first, pending)
      await first.query('commit')
      assert.equal((await pending).rows[0].seat.joined, false)
      await second.query('commit')
    })
    assert.equal(await seatCount(game.id), 3)
  })

  test('nobody joins a game while it finishes, and a finish sees who just joined', async () => {
    const finished = await createGame(55, 40)
    await withTwoTransactions(HOST_ID, await newPerson(), async (finalizer, joiner) => {
      await finishGame(finalizer, finished.id)
      const pending = join(joiner, finished.id)
      await waitForLock(joiner, finalizer, pending)
      await finalizer.query('commit')
      await assert.rejects(pending, { code: 'VSFIN' })
    })
    assert.equal(await seatCount(finished.id), 2)

    const open = await createGame(55, 40)
    await withTwoTransactions(await newPerson(), HOST_ID, async (joiner, finalizer) => {
      await join(joiner, open.id)
      const pending = finishGame(finalizer, open.id)
      await waitForLock(finalizer, joiner, pending)
      await joiner.query('commit')
      await assert.rejects(pending, /Every player must save a score/)
    })
  })

  test('parallel wrong codes cannot slip past the limit', async () => {
    const person = await newPerson()
    for (let attempt = 0; attempt < 9; attempt += 1) {
      await observer.query('select private.log_attempt($1, $2)', ['join-code:user', person])
    }
    await withTwoTransactions(person, person, async (first, second) => {
      await join(first, null, 'WRONG1')
      const pending = join(second, null, 'WRONG2')
      await waitForLock(second, first, pending)
      await first.query('commit')
      await assert.rejects(pending, { code: 'VSLIM' })
    })
  })
})

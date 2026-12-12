import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { replayScoreMigrations } from './replay-score-migrations.js'

const HOST_ID = '00000000-0000-4000-8000-000000000001'
const PLAYER_ID = '00000000-0000-4000-8000-000000000002'
const SESSION_ID = '00000000-0000-4000-8000-000000000003'
let db

before(async () => {
  db = await PGlite.create({ extensions: { pgcrypto } })
  await replayScoreMigrations((sql) => db.exec(sql), (sql) => db.transaction((tx) => tx.exec(sql)))

  await db.query('insert into auth.users (id) values ($1), ($2)', [HOST_ID, PLAYER_ID])
  await db.query(
    `insert into public.game_sessions (id, created_by, join_code, expected_player_count)
     values ($1, $2, 'GUARD1', 2)`,
    [SESSION_ID, HOST_ID],
  )
  await db.query(
    'insert into public.session_players (session_id, user_id) values ($1, $2), ($1, $3)',
    [SESSION_ID, HOST_ID, PLAYER_ID],
  )
})

after(() => db?.close())

async function asPlayer(userId, sql, params = []) {
  return db.transaction(async (tx) => {
    await tx.query(
      `select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)`,
      [JSON.stringify({ sub: userId, role: 'authenticated' }), userId],
    )
    await tx.exec('set local role authenticated')
    return (await tx.query(sql, params)).rows
  })
}

function insertSeat(userId, total, guestEntryId = null) {
  return asPlayer(userId,
    `insert into public.session_scores
       (session_id, owner_user_id, scored_by_user_id, duke_slug, inputs, score_total, confirmed_revision, guest_entry_id)
     values ($1, $2, $2, 'waybright_the_wise', jsonb_build_object('vp', $3::integer), $3, 1, $4) returning id`,
    [SESSION_ID, userId, total, guestEntryId])
}

test('a host finish rejects pending score writes and preserves the result until reopened', async () => {
  await insertSeat(HOST_ID, 55)
  const [{ id: playerSeat }] = await insertSeat(PLAYER_ID, 40)
  await assert.rejects(() => insertSeat(PLAYER_ID, 41), { code: '23505' })

  // A client preflight saw an open game, then the host committed Finish
  // before that client's score update reached the database.
  const beforeFinish = await asPlayer(PLAYER_ID,
    'select game_locked from public.session_scores where id = $1', [playerSeat])
  assert.deepEqual(beforeFinish, [{ game_locked: false }])
  await asPlayer(HOST_ID, 'select public.finish_game($1)', [SESSION_ID])

  await assert.rejects(() => asPlayer(PLAYER_ID,
    `update public.session_scores
     set score_total = 99, game_locked = false, included_in_stats = false where id = $1`,
    [playerSeat]), { code: 'VSFIN' })
  await assert.rejects(
    () => asPlayer(PLAYER_ID,
      'update public.session_scores set draft_score_total = 99 where id = $1', [playerSeat]),
    { code: 'VSFIN' },
  )
  await assert.rejects(() => insertSeat(HOST_ID, 15, '00000000-0000-4000-8000-000000000004'),
    { code: 'VSFIN' })

  const readPlacement = () => asPlayer(PLAYER_ID,
    `select score_total, game_locked, included_in_stats, placement, is_winner
     from public.session_scores where id = $1`, [playerSeat])
  assert.deepEqual(await readPlacement(), [{
    score_total: 40, game_locked: true, included_in_stats: true, placement: 2, is_winner: false,
  }])

  await asPlayer(HOST_ID, 'select public.reopen_finished_game($1)', [SESSION_ID])
  const [{ score_revision: revision }] = await asPlayer(HOST_ID,
    'select score_revision from public.game_sessions where id = $1', [SESSION_ID])
  assert.equal(revision, 2)
  const updated = await asPlayer(PLAYER_ID,
    `update public.session_scores set score_total = 42, confirmed_revision = $2
     where id = $1 and not game_locked returning score_total, confirmed_revision`,
    [playerSeat, revision])
  assert.deepEqual(updated, [{ score_total: 42, confirmed_revision: 2 }])
})

async function openGame(sessionId, joinCode) {
  await db.query(
    `insert into public.game_sessions (id, created_by, join_code, expected_player_count)
     values ($1, $2, $3, 2)`,
    [sessionId, HOST_ID, joinCode],
  )
  await db.query(
    'insert into public.session_players (session_id, user_id) values ($1, $2), ($1, $3)',
    [sessionId, HOST_ID, PLAYER_ID],
  )
}

function insertSeatIn(sessionId, userId, total, extraColumns = {}) {
  const names = Object.keys(extraColumns)
  return asPlayer(userId,
    `insert into public.session_scores
       (session_id, owner_user_id, scored_by_user_id, duke_slug, inputs, score_total, confirmed_revision
        ${names.map((name) => `, ${name}`).join('')})
     values ($1, $2, $2, 'waybright_the_wise', jsonb_build_object('vp', $3::integer), $3, 1
        ${names.map((_, index) => `, $${index + 4}`).join('')})
     returning id`,
    [sessionId, userId, total, ...Object.values(extraColumns)])
}

test('a player cannot write a result on an open seat, so the game stays open to first saves', async () => {
  const sessionId = '00000000-0000-4000-8000-000000000010'
  await openGame(sessionId, 'GUARD2')

  await assert.rejects(() => insertSeatIn(sessionId, PLAYER_ID, 40, { is_winner: true }), { code: '42501' })
  await assert.rejects(() => insertSeatIn(sessionId, PLAYER_ID, 40, { placement: 1 }), { code: '42501' })
  const [{ id: playerSeat }] = await insertSeatIn(sessionId, PLAYER_ID, 40)

  for (const change of [
    'game_locked = true',
    'included_in_stats = true',
    'game_locked = true, included_in_stats = true, is_winner = true, placement = 1',
    'is_winner = true',
    'placement = 1',
  ]) {
    await assert.rejects(
      () => asPlayer(PLAYER_ID, `update public.session_scores set ${change} where id = $1`, [playerSeat]),
      { code: '42501' },
      change,
    )
  }

  // The app's own commit still goes through: it clears both flags and stamps
  // the revision it confirmed.
  const committed = await asPlayer(PLAYER_ID,
    `update public.session_scores
     set score_total = 45, game_locked = false, included_in_stats = false, confirmed_revision = 1
     where id = $1 returning score_total, game_locked, placement, is_winner`, [playerSeat])
  assert.deepEqual(committed, [{ score_total: 45, game_locked: false, placement: null, is_winner: null }])

  // Nothing was locked, so the host's first save is accepted, and the finish
  // writes the result.
  await insertSeatIn(sessionId, HOST_ID, 50)
  await asPlayer(HOST_ID, 'select public.finish_game($1)', [sessionId])
  const results = await asPlayer(HOST_ID,
    `select owner_user_id, game_locked, included_in_stats, placement, is_winner
     from public.session_scores where session_id = $1 order by placement`, [sessionId])
  assert.deepEqual(results, [
    { owner_user_id: HOST_ID, game_locked: true, included_in_stats: true, placement: 1, is_winner: true },
    { owner_user_id: PLAYER_ID, game_locked: true, included_in_stats: true, placement: 2, is_winner: false },
  ])
})

test('the tiebreak finish can still write the result the host picked', async () => {
  const sessionId = '00000000-0000-4000-8000-000000000011'
  await openGame(sessionId, 'GUARD3')
  const [{ id: hostSeat }] = await insertSeatIn(sessionId, HOST_ID, 50)
  const [{ id: playerSeat }] = await insertSeatIn(sessionId, PLAYER_ID, 50)

  await asPlayer(HOST_ID, 'select public.finish_game_with_tiebreak($1, $2::uuid[])',
    [sessionId, [playerSeat, hostSeat]])
  const results = await asPlayer(HOST_ID,
    `select id, game_locked, placement, is_winner
     from public.session_scores where session_id = $1 order by placement`, [sessionId])
  assert.deepEqual(results, [
    { id: playerSeat, game_locked: true, placement: 1, is_winner: true },
    { id: hostSeat, game_locked: true, placement: 2, is_winner: false },
  ])
})

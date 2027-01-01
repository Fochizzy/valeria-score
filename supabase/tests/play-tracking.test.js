// Private play records from play.valeria-ck.org: who can reach them, that a
// repeated delivery adds nothing, and that the totals agree with the turns.
// Every name, key and game below is made up.
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { after, before, test } from 'node:test'
import { openDatabase } from './database.js'

const KEY = 'made-up-key-for-tests-only'
const DENIED = { code: '42501' }
let world, member, stranger

const board = (gold, strength, magic, vp, citizens = ['starterPeasant', 'starterKnight'], monsters = [], domains = []) =>
  ({ gold, strength, magic, vp, citizens, monsters, domains, flipped: [], relic: null })
const effect = (seat, gained = {}, lost = {}, other = {}) => ({ seat, gained, lost, other })

/** A two-player game of two turns, in the shape the game server sends. */
function playedGame({ table = randomUUID(), game = randomUUID() } = {}) {
  const act = (seq, seat, turn, type, effects, more = {}) => ({
    kind: 'action', game, seq, source: 'live', at: 1767225600000 + seq * 1000, seat, turn, round: 1, phase: 'action',
    active: turn, type, label: type, card: null, stack: null, target: null, cost: {}, details: {}, hidden: false,
    dice: [], harvest: [], log: [`line ${seq}`], effects, ...more,
  })
  const head = {
    kind: 'game', game, table, mode: 'standard', chapter: null, engine: 'current', source: 'live', complete: true,
    missing: null, startedAt: 1767225600000, playerCount: 2, first: 1, expansions: ['flames', 'samurai'],
    citizens: ['cleric', 'merchant'], layout: { regions: ['Hills'] }, settings: { generator: true },
    players: [
      { seat: 1, name: 'Ada', account: 'pseudonym-ada', start: board(2, 1, 1, 0) },
      { seat: 2, name: 'Bo', account: 'pseudonym-bo', start: board(2, 1, 1, 0) },
    ],
  }
  const actions = [
    act(4, 1, 1, 'duke', [], { hidden: true, details: { offered: ['waryn', 'mico'] }, card: 'waryn' }),
    act(5, 1, 1, 'roll', [effect(1, { gold: 2 }), effect(2, { strength: 1 })], { dice: [3, 4] }),
    act(6, 1, 1, 'recruit', [effect(1, { citizens: ['cleric'] }, { gold: 3 })], { card: 'cleric', stack: 5, cost: { gold: 3 } }),
    act(7, 2, 2, 'roll', [effect(1, { magic: 1 }), effect(2, { gold: 1 }, {}, { flipped: ['starterKnight'] })], { dice: [1, 5] }),
    act(8, 2, 2, 'slay', [effect(1, {}, { gold: 1 }), effect(2, { monsters: ['goblin'], vp: 1, gold: 1 }, { strength: 2 })],
      { card: 'goblin', target: 1, cost: { strength: 2 } }),
  ]
  const result = {
    kind: 'result', game, finishedAt: 1767225700000, rounds: 1, turns: 2, roundScores: [[5, 7]],
    players: [
      { seat: 1, duke: 'waryn', placement: 2, winner: false, inputs: { vp: 0 }, total: 5, monsters: 0, domains: 0, board: 0,
        dukePoints: 5, final: board(0, 1, 2, 0, ['starterPeasant', 'starterKnight', 'cleric']) },
      { seat: 2, duke: 'mico', placement: 1, winner: true, inputs: { vp: 1 }, total: 7, monsters: 1, domains: 0, board: 1,
        dukePoints: 5, final: board(4, 0, 1, 1, undefined, ['goblin']) },
    ],
  }
  return { table, game, head, actions, result, all: [head, ...actions, result] }
}

const send = (items, { key = KEY, who = null } = {}) =>
  world.rpc(who, 'record_play_tracking($1, $2::jsonb)', [key, JSON.stringify(items)])
const rows = async (sql, params = []) => (await world.db.query(sql, params)).rows
const snapshot = async (game) => ({
  game: await rows('select * from play_tracking.games where id = $1', [game]),
  players: await rows('select * from play_tracking.players where game_id = $1 order by seat', [game]),
  actions: await rows('select * from play_tracking.actions where game_id = $1 order by seq', [game]),
  effects: await rows('select * from play_tracking.effects where game_id = $1 order by seq, seat', [game]),
})
async function actingAs(role, sql) {
  return world.db.transaction(async (tx) => {
    await tx.exec(`set local role ${role}`)
    return (await tx.query(sql)).rows
  })
}

before(async () => {
  world = await openDatabase()
  member = await world.person('Marcus')
  stranger = await world.person('', { anonymous: true })
  await world.db.query(`insert into play_tracking.ingest_keys (key_hash, label) values ($1, 'test')`,
    [createHash('sha256').update(KEY).digest()])
})
after(() => world?.close())

test('nobody can read or change the records through the public API, registered or not', async () => {
  const { game, all } = playedGame()
  await send(all)
  const relations = (await rows(`select c.relname as name from pg_class c
    where c.relnamespace = 'play_tracking'::regnamespace and c.relkind in ('r', 'v') order by 1`)).map((r) => r.name)
  assert.deepEqual(relations, ['actions', 'effects', 'game_totals', 'games', 'ingest_keys', 'players', 'turn_totals'])
  for (const who of [null, member, stranger]) {
    for (const name of relations) {
      await assert.rejects(world.as(who, `select * from play_tracking.${name}`), DENIED, `${who?.name} ${name}`)
    }
    await assert.rejects(world.as(who, 'delete from play_tracking.games'), DENIED)
    await assert.rejects(world.as(who, `insert into play_tracking.ingest_keys values (sha256('x'), 'mine')`), DENIED)
  }
  // Row level security still stands if someone grants access by mistake.
  const bare = await rows(`select relname from pg_class where relnamespace = 'play_tracking'::regnamespace
    and relkind = 'r' and not relrowsecurity`)
  assert.deepEqual(bare, [])
  assert.deepEqual(await rows(`select policyname from pg_policies where schemaname = 'play_tracking'`), [])
  await world.db.transaction(async (tx) => {
    await tx.exec('grant usage on schema play_tracking to authenticated; grant select on all tables in schema play_tracking to authenticated')
    await tx.exec('set local role authenticated')
    for (const name of relations) assert.deepEqual((await tx.query(`select * from play_tracking.${name}`)).rows, [], name)
    await tx.rollback()
  })
  // Trusted server code can read the records, but not the key list.
  assert.equal((await actingAs('service_role', `select * from play_tracking.game_totals where game_id = '${game}'`)).length, 2)
  await assert.rejects(actingAs('service_role', 'select * from play_tracking.ingest_keys'), DENIED)
})

test('only the game server can add records, and it learns nothing but a count', async () => {
  const { game, all } = playedGame()
  for (const key of [null, '', 'guess', createHash('sha256').update(KEY).digest('hex')]) {
    await assert.rejects(send(all, { key }), DENIED)
  }
  await assert.rejects(send(all, { who: member }), DENIED)
  await assert.rejects(send(all, { who: stranger }), DENIED)
  assert.deepEqual((await snapshot(game)).game, [])
  assert.equal(await send(all), all.length)

  await world.db.query('update play_tracking.ingest_keys set retired_at = now()')
  await assert.rejects(send(all), DENIED)
  await world.db.query('update play_tracking.ingest_keys set retired_at = null')
})

test('sending records again, in whole or in part, changes nothing', async () => {
  const { game, all } = playedGame()
  await send(all.slice(0, 4))
  await send(all)
  const once = await snapshot(game)
  assert.deepEqual(once.actions.map((a) => Number(a.seq)), [4, 5, 6, 7, 8])
  assert.equal(once.effects.length, 7)
  await send(all)
  await send(all.slice(2, 5))
  assert.deepEqual(await snapshot(game), once)
})

test('a batch with one bad record stores none of it, so a retry can send the rest', async () => {
  const { game, head, actions } = playedGame()
  await assert.rejects(send([head, { ...actions[0], seq: 'four' }]))
  await assert.rejects(send([head, { kind: 'surprise', game }]), { code: '22023' })
  await assert.rejects(send({ ...head }), { code: '22023' })
  assert.deepEqual((await snapshot(game)).game, [])
  // An action cannot arrive before its game.
  await assert.rejects(send([actions[0]]), { code: '23503' })
})

test('turns and totals agree with the actions and with the final boards', async () => {
  const { game, all } = playedGame()
  await send(all)
  const turns = await rows(`select turn, seat, active_seat, actions::int, recruits::int, slays::int, gold_gained::int, gold_lost::int,
    strength_gained::int, strength_lost::int, magic_gained::int, vp_gained::int, citizens_gained, monsters_gained
    from play_tracking.turn_totals where game_id = $1 order by turn, seat`, [game])
  const turn = (turnNumber, seat, more) => ({ turn: turnNumber, seat, active_seat: turnNumber, actions: 0, recruits: 0, slays: 0,
    gold_gained: 0, gold_lost: 0, strength_gained: 0, strength_lost: 0, magic_gained: 0, vp_gained: 0,
    citizens_gained: [], monsters_gained: [], ...more })
  assert.deepEqual(turns, [
    turn(1, 1, { actions: 3, recruits: 1, gold_gained: 2, gold_lost: 3, citizens_gained: ['cleric'] }),
    turn(1, 2, { strength_gained: 1 }),
    turn(2, 1, { magic_gained: 1, gold_lost: 1 }),
    turn(2, 2, { actions: 2, slays: 1, gold_gained: 2, strength_lost: 2, vp_gained: 1, monsters_gained: ['goblin'] }),
  ])
  const totals = await rows('select * from play_tracking.game_totals where game_id = $1 order by seat', [game])
  assert.deepEqual(totals.map((t) => [t.name, t.duke, t.placement, t.is_winner, t.score_total, t.adds_up]), [
    ['Ada', 'waryn', 2, false, 5, true], ['Bo', 'mico', 1, true, 7, true],
  ])
  assert.deepEqual(totals[0].expansions, ['flames', 'samurai'])
  assert.deepEqual(totals[0].citizens, ['cleric', 'merchant'])
  for (const total of totals) {
    for (const column of ['actions', 'recruits', 'slays', 'builds', 'gold_gained', 'gold_lost', 'strength_gained',
      'strength_lost', 'magic_gained', 'magic_lost', 'vp_gained', 'vp_lost']) {
      const [{ sum }] = await rows(`select sum(${column}) from play_tracking.turn_totals where game_id = $1 and seat = $2`, [game, total.seat])
      assert.equal(total[column], sum, column)
    }
    assert.equal(Number(total.turns_taken), 1)
  }
  // A lost record shows up as a mismatch instead of passing silently.
  await world.db.query('delete from play_tracking.actions where game_id = $1 and seq = 7', [game])
  assert.deepEqual((await rows('select adds_up from play_tracking.game_totals where game_id = $1 order by seat', [game]))
    .map((r) => r.adds_up), [false, false])
})

test('games from before tracking are marked, and unknown amounts stay unknown', async () => {
  const { game, head, actions, result } = playedGame()
  const old = { ...head, source: 'backfill', complete: false, missing: 'Turns before 2 were not saved.', startedAt: null,
    players: head.players.map((p) => ({ ...p, start: null })) }
  const notice = { ...actions[2], seq: 6, source: 'notice', at: null, effects: [effect(1, { citizens: ['cleric'] }, {})], cost: null }
  const line = { ...actions[1], seq: -1, source: 'log', at: null, type: 'harvest', effects: [effect(1, { gold: 2 }, {})] }
  await send([old, line, notice])
  // The same game goes on after tracking begins.
  await send([actions[3], actions[4], { ...head }, result])
  const { game: [row], actions: saved, effects } = await snapshot(game)
  assert.deepEqual([row.source, row.complete, row.missing, row.started_at], ['backfill', false, 'Turns before 2 were not saved.', null])
  assert.deepEqual(saved.map((a) => a.source), ['log', 'notice', 'live', 'live'])
  assert.deepEqual([effects[0].gold_gained, effects[0].gold_lost, effects[1].gold_lost], [2, null, null])
  const [turn] = await rows('select * from play_tracking.turn_totals where game_id = $1 and turn = 1 and seat = 1', [game])
  assert.deepEqual([Number(turn.gold_gained), turn.gold_lost, Number(turn.actions), turn.complete], [2, null, 1, false])
  const totals = await rows('select adds_up from play_tracking.game_totals where game_id = $1', [game])
  assert.deepEqual(totals.map((t) => t.adds_up), [null, null])

  const lost = playedGame()
  await send(lost.all)
  const gap = { kind: 'gap', game: lost.game, missing: 'The action at revision 9 could not be recorded.' }
  await send([gap])
  await send([gap])
  const [after] = (await snapshot(lost.game)).game
  assert.deepEqual([after.complete, after.missing], [false, gap.missing])
})

test('a campaign chapter opens before its board and keeps its first start time', async () => {
  const { game, head, actions, result } = playedGame()
  const opening = { ...head, mode: 'two-chairs', chapter: 3, startedAt: 1767220000000, layout: {},
    players: head.players.map((p) => ({ ...p, start: null })) }
  const bid = { ...actions[0], seq: 2, turn: null, round: null, active: null, type: 'campaign', phase: 'campaign:bid' }
  await send([opening, bid])
  await send([{ ...opening, startedAt: head.startedAt, layout: head.layout, players: head.players }, ...actions, result])
  const saved = await snapshot(game)
  assert.equal(saved.game[0].started_at.getTime(), 1767220000000)
  assert.deepEqual(saved.game[0].layout, head.layout)
  assert.deepEqual(saved.players[0].start_board, head.players[0].start)
  const [decisions] = await rows('select * from play_tracking.turn_totals where game_id = $1 and turn = 0 and seat = 1', [game])
  assert.deepEqual([Number(decisions.actions), decisions.active_seat], [1, null])
  const totals = await rows('select adds_up, turns_taken::int from play_tracking.game_totals where game_id = $1', [game])
  assert.deepEqual(totals, [{ adds_up: true, turns_taken: 1 }, { adds_up: true, turns_taken: 1 }])
})

test('erasing a game or a whole table removes every trace of it and nothing else', async () => {
  const table = randomUUID()
  const [one, two, other] = [playedGame({ table }), playedGame({ table }), playedGame()]
  for (const { all } of [one, two, other]) await send(all)
  const count = async () => (await rows(`select
    (select count(*)::int from play_tracking.actions where game_id = any($1)) as actions,
    (select count(*)::int from play_tracking.effects where game_id = any($1)) as effects,
    (select count(*)::int from play_tracking.players where game_id = any($1)) as players`, [[one.game, two.game, other.game]]))[0]
  assert.deepEqual(await count(), { actions: 15, effects: 21, players: 6 })
  await send([{ kind: 'forget', game: one.game }])
  assert.deepEqual(await count(), { actions: 10, effects: 14, players: 4 })
  await send([{ kind: 'forget', table }])
  assert.deepEqual(await count(), { actions: 5, effects: 7, players: 2 })
  assert.equal((await snapshot(other.game)).game.length, 1)
})

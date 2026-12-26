// A guest's own join link: who may open it, what they may change, and where
// the score ends up.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, test } from 'node:test'
import { openDatabase } from './database.js'

let world, host

before(async () => {
  world = await openDatabase()
  host = await world.person('Hannah', { playerId: 'HANNAH' })
})
after(() => world?.close())

async function tableWithGuest(adder = host) {
  const game = await world.table(host, 2)
  if (adder !== host) await world.sit(adder, game.code)
  const [guest] = await world.as(adder,
    `insert into public.guest_profiles (display_name, public_player_id, owner_user_id)
     values ('Greta', $2, $1) returning id`, [adder.id, `G${randomUUID().slice(0, 8)}`])
  const entryId = randomUUID()
  // What lib/guest-session-entry.ts inserts.
  const [seat] = await world.save(adder, game.id, 0, {
    guest_profile_id: guest.id, guest_entry_id: entryId, player_name: 'Greta',
    duke_slug: null, inputs: '{}', confirmed_revision: 0,
  })
  return { game, guest, entryId, seat }
}
const open = (who, game, entryId) => world.rpc(who, 'open_guest_seat($1, $2)', [game.code, entryId])
const row = async (seat) => (await world.db.query('select * from public.session_scores where id = $1', [seat.id])).rows[0]
/** The update the app sends for a guest row: buildScoreCommitPayload without the owner. */
const score = (who, seat, total) => world.as(who,
  `update public.session_scores
   set duke_slug = 'waybright_the_wise', inputs = $2, score_total = $3, player_name = 'Greta',
       confirmed_revision = 1, updated_at = now()
   where id = $1 and game_locked is not true returning id`,
  [seat.id, JSON.stringify({ vp: total }), total])

test('a phone with no account opens the link, scores, and the game counts for the guest', async () => {
  const { game, guest, entryId, seat } = await tableWithGuest()
  const phone = await world.person('', { anonymous: true })
  assert.deepEqual(await score(phone, seat, 5), [], 'nothing before opening the link')

  assert.deepEqual(await open(phone, game, entryId), {
    id: game.id, join_code: game.code, created_by: host.id, joined: false, has_own_seat: false,
    guest: { entry_id: entryId, profile_id: guest.id, name: 'Greta' },
  })
  assert.equal((await world.as(phone, 'select id from public.game_sessions where id = $1', [game.id])).length, 1)
  assert.equal(await world.rpc(phone, 'can_access_game_session($1)', [game.id]), true)
  assert.equal((await score(phone, seat, 77)).length, 1)

  // No seat of their own, so the host does not wait for one.
  await world.save(host, game.id, 20)
  await world.rpc(host, 'finish_game($1)', [game.id])
  const saved = await row(seat)
  assert.equal(saved.guest_profile_id, guest.id)
  assert.equal(saved.owner_user_id, host.id)
  assert.equal(saved.score_total, 77)
  assert.equal(saved.is_winner, true)
  assert.equal(saved.included_in_stats, true)
  const seats = await world.db.query('select count(*)::int as n from public.session_scores where session_id = $1', [game.id])
  assert.equal(seats.rows[0].n, 2)

  // Reopening the link after the end still leads back; a stranger is refused.
  assert.equal((await open(phone, game, entryId)).id, game.id)
  await assert.rejects(open(await world.person('', { anonymous: true }), game, entryId), { code: 'VSFIN' })
})

test('an account holder can score the guest too, and it stays the guest\'s score', async () => {
  const { game, guest, entryId, seat } = await tableWithGuest()
  const marcus = await world.person('Marcus')
  await world.sit(marcus, game.code)
  assert.equal((await open(marcus, game, entryId)).has_own_seat, true)
  assert.equal((await score(marcus, seat, 40)).length, 1)
  assert.equal((await row(seat)).guest_profile_id, guest.id)
  await assert.rejects(world.as(marcus,
    'update public.session_scores set owner_user_id = $2 where id = $1', [seat.id, marcus.id]), { code: '42501' })
})

test('the editor cannot change whose seat it is, rename it or remove it', async () => {
  const { game, entryId, seat } = await tableWithGuest()
  const other = await tableWithGuest()
  for (const who of [await world.person('', { anonymous: true }), await world.person('Marcus')]) {
    await open(who, game, entryId)
    for (const change of [
      `guest_profile_id = '${other.guest.id}'`, `guest_entry_id = '${randomUUID()}'`,
      `owner_user_id = '${who.id}'`, `scored_by_user_id = '${host.id}'`, 'guest_entry_id = null, guest_profile_id = null',
    ]) {
      await assert.rejects(world.as(who, `update public.session_scores set ${change} where id = $1`, [seat.id]), { code: '42501' }, change)
    }
    await world.as(who, `update public.session_scores set player_name = 'Rude' where id = $1`, [seat.id])
    assert.equal((await row(seat)).player_name, 'Greta')
    await assert.rejects(world.as(who, 'delete from public.session_scores where id = $1', [seat.id]), { code: '42501' })
    assert.deepEqual(await score(who, other.seat, 9), [], 'another guest stays closed')
  }
})

test('an anonymous player cannot turn their own seat into a guest\'s', async () => {
  const { game, guest } = await tableWithGuest()
  const sam = await world.person('', { anonymous: true })
  await world.sit(sam, game.code, 'Sam')
  const [own] = await world.save(sam, game.id, 10)
  await assert.rejects(world.as(sam,
    'update public.session_scores set guest_profile_id = $2, guest_entry_id = $3, owner_user_id = $4 where id = $1',
    [own.id, guest.id, randomUUID(), host.id]), { code: '42501' })
  assert.equal((await world.as(sam, 'update public.session_scores set score_total = 11 where id = $1 returning id', [own.id])).length, 1)
})

test('the host and whoever added the guest can always edit; a second phone takes over', async () => {
  const marcus = await world.person('Marcus')
  const { game, entryId, seat } = await tableWithGuest(marcus)
  const first = await world.person('', { anonymous: true })
  const second = await world.person('', { anonymous: true })
  await open(first, game, entryId)
  await open(second, game, entryId)
  assert.deepEqual(await score(first, seat, 1), [])
  assert.equal((await score(second, seat, 2)).length, 1)
  assert.equal((await score(marcus, seat, 3)).length, 1)
  assert.equal((await score(host, seat, 4)).length, 1)

  // The owner opening the link does not take it from the phone that has it.
  await open(marcus, game, entryId)
  assert.equal((await row(seat)).scored_by_user_id, second.id)
  assert.equal((await world.as(marcus, 'delete from public.session_scores where id = $1 returning id', [seat.id])).length, 1)
})

test('a wrong link gives nothing and is counted', async () => {
  const { game } = await tableWithGuest()
  const phone = await world.person('', { anonymous: true })
  for (let index = 0; index < 10; index += 1) assert.equal(await open(phone, game, randomUUID()), null)
  await assert.rejects(open(phone, game, randomUUID()), { code: 'VSLIM' })
  await assert.rejects(world.as(null, 'select public.open_guest_seat($1, $2)', [game.code, randomUUID()]), { code: '42501' })
})

test('a phone that opened the link sees the names at that table and no others', async () => {
  const { game, entryId } = await tableWithGuest()
  const nora = await world.person('Nora')
  await world.sit(nora, game.code)
  const otherHost = await world.person('Oscar')
  await world.table(otherHost, 2)

  const phone = await world.person('', { anonymous: true })
  const names = async (who) =>
    (await world.as(who, 'select id, display_name from public.profiles where id <> $1', [who.id]))
      .map((person) => person.display_name).sort()

  assert.deepEqual(await names(phone), [], 'nobody before opening the link')
  await open(phone, game, entryId)
  assert.deepEqual(await names(phone), ['Hannah', 'Nora'])

  // When someone else opens the link, the first phone loses the names again.
  await open(await world.person('', { anonymous: true }), game, entryId)
  assert.deepEqual(await names(phone), [])
})

// Invitations, tried from both sides and by people who are neither.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, test } from 'node:test'
import { openDatabase } from './database.js'

let world

before(async () => { world = await openDatabase() })
after(() => world?.close())

const invite = (host, game, who) =>
  world.rpc(host, 'invite_player_to_session($1, $2)', [game.id, who.id])
const respond = (who, id, accept, block = false) =>
  world.rpc(who, 'respond_to_session_invite($1, $2, $3)', [id, accept, block])
const inbox = (who) => world.as(who, 'select * from public.list_my_session_invites()')
const sent = (host, game) => world.as(host,
  'select player_name, status from public.list_session_invites($1)', [game.id])

async function pair(expected = 3) {
  const host = await world.person('Hannah')
  const marcus = await world.person('Marcus', { playerId: `M${randomUUID().slice(0, 8)}` })
  return { host, marcus, game: await world.table(host, expected) }
}

test('the invited player sees who and which table, accepts, and has a seat', async () => {
  const { host, marcus, game } = await pair()
  const { invite_id: id, status } = await invite(host, game, marcus)
  assert.equal(status, 'pending')

  const [seen] = await inbox(marcus)
  assert.equal(seen.inviter_name, 'Hannah')
  assert.equal(seen.join_code, game.code)
  // Being invited is not being at the table.
  assert.deepEqual(await world.as(marcus, 'select id from public.game_sessions'), [])
  assert.deepEqual(await sent(host, game), [{ player_name: 'Marcus', status: 'pending' }])

  const accepted = { status: 'accepted', id: game.id, join_code: game.code, created_by: host.id }
  assert.deepEqual(await respond(marcus, id, true), accepted)
  assert.deepEqual(await respond(marcus, id, true), accepted, 'a second tap is safe')
  assert.deepEqual(await world.as(marcus, 'select id from public.game_sessions'), [{ id: game.id }])
  assert.deepEqual(await inbox(marcus), [])
  assert.deepEqual(await sent(host, game), [{ player_name: 'Marcus', status: 'accepted' }])
  await world.save(marcus, game.id, 12)
  await assert.rejects(invite(host, game, marcus), /already in this game/)

  // Removed by the host, an old acceptance does not let them back in.
  await world.rpc(host, 'remove_player_from_session($1, $2)', [game.id, marcus.id])
  await assert.rejects(respond(marcus, id, true), /no longer open/)
})

test('declining ends it for that table', async () => {
  const { host, marcus, game } = await pair()
  const { invite_id: id } = await invite(host, game, marcus)
  assert.deepEqual(await respond(marcus, id, false), { status: 'declined' })
  await assert.rejects(respond(marcus, id, true), /no longer open/)
  await assert.rejects(invite(host, game, marcus), /declined this invitation/)
  assert.deepEqual(await sent(host, game), [{ player_name: 'Marcus', status: 'declined' }])
  assert.equal((await invite(host, await world.table(host), marcus)).status, 'pending')
})

test('only the host invites, and only from their own open table', async () => {
  const { host, marcus, game } = await pair()
  const member = await world.person('Mia')
  const outsider = await world.person('Olivia')
  await world.rpc(member, 'join_session_by_code($1)', [game.code])
  await assert.rejects(invite(member, game, marcus), { code: '42501' })
  await assert.rejects(invite(outsider, game, marcus), { code: '42501' })
  await assert.rejects(invite(outsider, { id: randomUUID() }, marcus), { code: '42501' })
  await assert.rejects(invite(host, game, host), /already in this game/)
  await assert.rejects(invite(null, game, marcus), { code: '42501' })
})

test('a made-up id and an anonymous player give the same answer', async () => {
  const { host, game } = await pair()
  const browser = await world.person('Sam', { anonymous: true })
  const answers = []
  for (const target of [browser, { id: randomUUID() }]) {
    await assert.rejects(invite(host, game, target), (error) => { answers.push(error.message); return true })
  }
  assert.equal(answers[0], answers[1])
})

test('nobody else can read, answer, cancel or write an invitation', async () => {
  const { host, marcus, game } = await pair()
  const { invite_id: id } = await invite(host, game, marcus)
  const outsider = await world.person('Olivia')
  const browser = await world.person('', { anonymous: true })
  await world.sit(browser, game.code, 'Sam')
  for (const who of [outsider, browser]) {
    assert.deepEqual(await world.as(who, 'select id from public.session_invites'), [])
    assert.deepEqual(await inbox(who), [])
    assert.deepEqual(await sent(who, game), [])
    await assert.rejects(respond(who, id, true), /no longer open/)
    await assert.rejects(world.rpc(who, 'cancel_session_invite($1)', [id]), /no longer open/)
  }
  await assert.rejects(respond(host, id, true), /no longer open/, 'the host cannot accept for them')
  for (const who of [host, marcus]) {
    await assert.rejects(world.as(who, `update public.session_invites set status = 'accepted'`), { code: '42501' })
    await assert.rejects(world.as(who, 'delete from public.session_invites'), { code: '42501' })
    await assert.rejects(world.as(who,
      'insert into public.session_invites (session_id, inviter_user_id, invitee_user_id) values ($1, $2, $3)',
      [game.id, host.id, marcus.id]), { code: '42501' })
  }
})

test('canceled, expired and finished invitations go away and cannot be accepted', async () => {
  const { host, marcus, game } = await pair(2)
  const canceled = await invite(host, game, marcus)
  await world.rpc(host, 'cancel_session_invite($1)', [canceled.invite_id])
  assert.deepEqual(await inbox(marcus), [])
  await assert.rejects(respond(marcus, canceled.invite_id, true), /no longer open/)
  assert.deepEqual(await sent(host, game), [])

  const expired = await invite(host, game, marcus)
  await world.db.query(`update public.session_invites set expires_at = now() - interval '1 second' where id = $1`, [expired.invite_id])
  assert.deepEqual(await inbox(marcus), [])
  await assert.rejects(respond(marcus, expired.invite_id, true), /no longer open/)
  assert.deepEqual(await sent(host, game), [{ player_name: 'Marcus', status: 'expired' }])

  const last = await invite(host, game, marcus)
  assert.notEqual(last.invite_id, expired.invite_id)
  const mia = await world.person('Mia')
  await world.rpc(mia, 'join_session_by_code($1)', [game.code])
  await world.save(mia, game.id, 1)
  await world.save(host, game.id, 2)
  await world.rpc(host, 'finish_game($1)', [game.id])
  assert.deepEqual(await inbox(marcus), [])
  await assert.rejects(respond(marcus, last.invite_id, true), { code: 'VSFIN' })
  await assert.rejects(invite(host, game, await world.person('New')), { code: 'VSFIN' })
})

test('accepting a full table is refused and can be tried again', async () => {
  const { host, marcus, game } = await pair(5)
  const { invite_id: id } = await invite(host, game, marcus)
  const others = []
  for (let index = 0; index < 4; index += 1) {
    const other = await world.person(`P${index}`)
    others.push(other)
    await world.rpc(other, 'join_session_by_code($1)', [game.code])
  }
  await assert.rejects(respond(marcus, id, true), { code: 'VSFUL' })
  await assert.rejects(invite(host, game, await world.person('New')), { code: 'VSFUL' })
  await world.rpc(host, 'remove_player_from_session($1, $2)', [game.id, others[0].id])
  assert.equal((await respond(marcus, id, true)).status, 'accepted')
})

test('a blocked sender cannot tell, and the other person hears nothing more', async () => {
  const { host, marcus, game } = await pair()
  const second = await world.table(host)
  const waiting = await invite(host, second, marcus)
  const { invite_id: id } = await invite(host, game, marcus)
  await respond(marcus, id, false, true)
  assert.deepEqual(await inbox(marcus), [], 'the other open invitation goes too')
  await assert.rejects(respond(marcus, waiting.invite_id, true), /no longer open/)

  const third = await world.table(host)
  const after = await invite(host, third, marcus)
  assert.equal(after.status, 'pending')
  assert.deepEqual(await sent(host, third), [{ player_name: 'Marcus', status: 'pending' }])
  assert.deepEqual(await inbox(marcus), [])
  assert.deepEqual(await world.as(marcus, 'select id from public.session_invites where id = $1', [after.invite_id]), [])
  assert.equal((await world.as(host, 'select id, status from public.session_invites where id = $1', [after.invite_id])).length, 1)
  await assert.rejects(world.as(host, 'select suppressed from public.session_invites'), { code: '42501' })
  assert.deepEqual(await world.as(host, 'select * from public.list_invite_blocks()'), [])

  assert.deepEqual(await world.as(marcus, 'select * from public.list_invite_blocks()'),
    [{ user_id: host.id, player_name: 'Hannah' }])
  await world.rpc(marcus, 'remove_invite_block($1)', [host.id])
  await invite(host, await world.table(host), marcus)
  assert.equal((await inbox(marcus)).length, 1)
})

test('inviting twice is one invitation, and the limits hold', async () => {
  const { host, marcus, game } = await pair()
  const first = await invite(host, game, marcus)
  assert.deepEqual(await invite(host, game, marcus), first)

  // Same person, five a day, whatever table and however often canceled.
  await world.rpc(host, 'cancel_session_invite($1)', [first.invite_id])
  for (let index = 0; index < 4; index += 1) {
    const again = await invite(host, game, marcus)
    await world.rpc(host, 'cancel_session_invite($1)', [again.invite_id])
  }
  await assert.rejects(invite(host, game, marcus), { code: 'VSLIM' })

  // Eight open per table.
  const busy = await world.person('Busy')
  const table = await world.table(busy)
  for (let index = 0; index < 8; index += 1) await invite(busy, table, await world.person(`F${index}`))
  await assert.rejects(invite(busy, table, await world.person('Ninth')), { code: 'VSLIM' })

  // Twenty an hour across tables.
  for (let index = 0; index < 12; index += 1) {
    await invite(busy, await world.table(busy), await world.person(`T${index}`))
  }
  await assert.rejects(invite(busy, await world.table(busy), await world.person('Last')), { code: 'VSLIM' })
})

test('one person sees at most ten open invitations', async () => {
  const target = await world.person('Target')
  for (let index = 0; index < 12; index += 1) {
    const sender = await world.person(`S${index}`)
    await invite(sender, await world.table(sender), target)
  }
  assert.equal((await inbox(target)).length, 10)
})

test('deleting an account takes its invitations and blocks with it', async () => {
  const { host, marcus, game } = await pair()
  const { invite_id: id } = await invite(host, game, marcus)
  await respond(marcus, id, false, true)
  await world.db.query('select public.delete_account_data($1)', [marcus.id])
  const { rows } = await world.db.query(
    `select (select count(*)::int from public.session_invites where invitee_user_id = $1) as invites,
            (select count(*)::int from private.invite_blocks where blocker_user_id = $1) as blocks`, [marcus.id])
  assert.deepEqual(rows, [{ invites: 0, blocks: 0 }])
})

test('realtime publishes the invitations table', async () => {
  const { rows } = await world.db.query(
    `select tablename from pg_publication_tables where pubname = 'supabase_realtime'`)
  assert.deepEqual(rows, [{ tablename: 'session_invites' }])
})

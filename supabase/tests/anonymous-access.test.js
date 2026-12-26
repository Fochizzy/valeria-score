// What someone with no account can and cannot do, tried from each side:
// a stranger who never joined, an anonymous player at the table, a
// registered player who is not at the table, and the host.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, test } from 'node:test'
import { openDatabase } from './database.js'

const DENIED = { code: '42501' }
let world, host, member, outsider, stranger, seated, game, guest

before(async () => {
  world = await openDatabase()
  host = await world.person('Hannah', { playerId: 'HANNAH' })
  member = await world.person('Marcus', { playerId: 'MARCUS', password: 'correct horse' })
  outsider = await world.person('Olivia', { playerId: 'OLIVIA' })
  stranger = await world.person('', { anonymous: true })
  seated = await world.person('', { anonymous: true })
  game = await world.table(host)
  await world.sit(seated, game.code, 'Sam')
  ;[guest] = await world.as(host,
    `insert into public.guest_profiles (display_name, public_player_id, owner_user_id, contact_email)
     values ('Greta', 'GRETA', $1, 'greta@example.com') returning id`, [host.id])
  await world.save(host, game.id, 50, {
    guest_profile_id: guest.id, guest_entry_id: randomUUID(), player_name: 'Greta',
  })
})
after(() => world?.close())

test('every table and function a signed-in user can reach has been reviewed for anonymous users', async () => {
  // A new table or function shows up here until someone decides whether
  // people with no account may use it. Closed tables carry a restrictive
  // `<table>_accounts_only` policy; closed functions check is_anonymous_caller().
  const { rows: tables } = await world.db.query(`
    select c.relname as name,
      exists (
        select 1 from pg_policies p
        where p.schemaname = 'public' and p.tablename = c.relname
          and p.permissive = 'RESTRICTIVE' and p.cmd = 'ALL'
          and p.policyname = c.relname || '_accounts_only'
      ) as closed
    from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm', 'p')
      and has_any_column_privilege('authenticated', c.oid, 'select, insert, update')
    order by 1`)
  assert.deepEqual(tables.filter((table) => !table.closed).map((table) => table.name),
    ['game_sessions', 'profiles', 'session_invites', 'session_players', 'session_scores'])

  const { rows: functions } = await world.db.query(`
    select distinct p.proname as name from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.prorettype <> 'trigger'::regtype
      and has_function_privilege('authenticated', p.oid, 'execute')
      and p.prosrc not like '%is_anonymous_caller()%'
    order by 1`)
  const reviewed = [
    'can_access_game_session', // yes or no about the caller's own access
    'cancel_session_invite', 'list_session_invites', // the sender's own rows
    'claim_guest_profile', // one-argument form: calls the guarded one
    'delete_game', 'delete_in_progress_session', // creator only, and they cannot create
    'delete_guest_profile', // owner only, and they cannot own guests
    'delete_my_profile', // stopped by the profiles trigger
    'duke_recent_totals', // reads a closed table as the caller
    'finish_game', 'finish_game_with_tiebreak', 'reopen_finished_game', // creator only
    'get_profile_dashboard', // reads as the caller
    'is_anonymous_caller',
    'is_session_member', // yes or no about the caller's own seat
    'join_session_by_code',
    'leave_all_games', 'leave_game', // their own seats
    'list_invite_blocks', 'list_my_session_invites', 'remove_invite_block',
    'open_guest_seat', // needs the join code and the guest's id; the row's guest cannot change
    'remove_player_from_session', // host only
    'respond_to_session_invite', // needs an invitation, and they cannot be invited
    // Two Chairs: private.two_chairs_me() refuses anyone without an account
    'two_chairs_create', 'two_chairs_join', 'two_chairs_list', 'two_chairs_open', 'two_chairs_save',
  ]
  assert.deepEqual(functions.map((row) => row.name).sort(), reviewed.sort())
})

test('a stranger who has not joined reads nothing but their own profile', async () => {
  for (const table of ['game_sessions', 'session_players', 'session_scores', 'guest_profiles',
    'player_scores', 'player_global_stats', 'duke_global_stats', 'duke_trend_stats',
    'solo_game_results', 'push_tokens', 'session_invites']) {
    const columns = table === 'session_invites' ? 'id' : '*'
    assert.deepEqual(await world.as(stranger, `select ${columns} from public.${table}`), [], table)
  }
  assert.deepEqual(await world.as(stranger, 'select id from public.profiles'), [{ id: stranger.id }])
})

test('a stranger cannot seat themselves, score or change anything without the code', async () => {
  await assert.rejects(world.as(stranger,
    'insert into public.session_players (session_id, user_id) values ($1, $2)', [game.id, stranger.id]), DENIED)
  await assert.rejects(world.save(stranger, game.id, 99), DENIED)
  assert.deepEqual(await world.as(stranger,
    'update public.session_scores set score_total = 0 where session_id = $1 returning id', [game.id]), [])
  assert.deepEqual(await world.as(stranger, 'delete from public.session_players returning id'), [])
  await assert.rejects(world.rpc(stranger, 'finish_game($1)', [game.id]))
  await assert.rejects(world.rpc(stranger, 'remove_player_from_session($1, $2)', [game.id, seated.id]), DENIED)
})

test('nobody without an account can host, own guests, keep solo games or register a phone', async () => {
  for (const who of [stranger, seated]) {
    await assert.rejects(world.as(who,
      `insert into public.game_sessions (created_by, join_code) values ($1, 'ZZZZZZ')`, [who.id]), DENIED)
    await assert.rejects(world.as(who,
      `insert into public.guest_profiles (display_name, owner_user_id) values ('x', $1)`, [who.id]), DENIED)
    await assert.rejects(world.as(who,
      `insert into public.push_tokens (token, user_id) values ('t', $1)`, [who.id]), DENIED)
    await assert.rejects(world.as(who,
      `insert into public.player_scores (session_id, user_id) values ($1, $2)`, [game.id, who.id]), DENIED)
    await assert.rejects(world.as(who,
      `insert into public.solo_game_results (owner_user_id, player_duke_slug, dark_lord_duke_slug,
         victory_condition, winner, resolution, player_total, dark_lord_total, player_inputs, dark_lord_inputs)
       values ($1, 'a', 'b', 'slay_all_monsters', 'player', 'contested', 1, 0, '{}', '{}')`, [who.id]), DENIED)
  }
})

test('search, password adding, claims, claim codes and invitations need an account', async () => {
  for (const [call, params] of [
    ['search_addable_profiles($1, $2)', ['Marcus', game.id]],
    ['add_player_to_session_verified($1, $2, $3)', [game.id, member.id, 'correct horse']],
    ['claim_guest_profile($1, $2)', ['GRETA', 'ABCDEFGH']],
    ['claim_guest_profile($1)', ['GRETA']],
    ['issue_guest_claim_code($1)', [guest.id]],
    ['invite_player_to_session($1, $2)', [game.id, member.id]],
  ]) {
    await assert.rejects(world.rpc(seated, call, params), { code: '42501', message: /^Create an account/ }, call)
  }
})

test('a seated anonymous player reads their table and nothing about guests beyond the seat', async () => {
  const [session] = await world.as(seated, 'select id, join_code from public.game_sessions')
  assert.deepEqual(session, { id: game.id, join_code: game.code })
  const names = await world.as(seated, 'select display_name from public.profiles order by 1')
  assert.deepEqual(names.map((row) => row.display_name), ['Hannah', 'Sam'])
  const seats = await world.as(seated, 'select player_name from public.session_scores')
  assert.deepEqual(seats, [{ player_name: 'Greta' }])
  assert.deepEqual(await world.as(seated, 'select * from public.guest_profiles'), [])
})

test('a seated anonymous player writes their own seat and no other', async () => {
  const [{ id: hostSeat }] = await world.save(host, game.id, 40)
  await assert.rejects(world.save(seated, game.id, 10, { owner_user_id: host.id }), DENIED)
  await assert.rejects(world.save(seated, game.id, 10,
    { guest_profile_id: guest.id, guest_entry_id: randomUUID() }), DENIED)

  const [{ id: ownSeat }] = await world.save(seated, game.id, 30)
  assert.deepEqual(await world.as(seated,
    'update public.session_scores set score_total = 35 where id = $1 returning score_total', [ownSeat]),
  [{ score_total: 35 }])

  assert.deepEqual(await world.as(seated,
    'update public.session_scores set score_total = 0 where id = $1 returning id', [hostSeat]), [])
  assert.deepEqual(await world.as(seated,
    'delete from public.session_scores where id = $1 returning id', [hostSeat]), [])
  for (const change of [
    `guest_profile_id = '${guest.id}'`,
    `guest_entry_id = '${randomUUID()}'`,
    'owner_user_id = null',
    `owner_user_id = '${host.id}'`,
    `scored_by_user_id = '${host.id}'`,
    'game_locked = true',
    'is_winner = true',
  ]) {
    await assert.rejects(world.as(seated,
      `update public.session_scores set ${change} where id = $1`, [ownSeat]), DENIED, change)
  }
})

test('an anonymous profile takes no Player ID, keeps a clean name, and cannot be deleted alone', async () => {
  await assert.rejects(world.as(seated,
    `update public.profiles set public_player_id = 'SQUAT' where id = $1`, [seated.id]), DENIED)
  await assert.rejects(world.as(seated, 'delete from public.profiles where id = $1', [seated.id]), DENIED)
  await assert.rejects(world.rpc(seated, 'delete_my_profile()'), DENIED)

  const rename = async (name) => (await world.as(seated,
    'update public.profiles set display_name = $2 where id = $1 returning display_name', [seated.id, name]))[0].display_name
  assert.equal(await rename('a'.repeat(5000)), 'a'.repeat(30))
  assert.equal(await rename('\u202Eevil\u200B\n\tname  x '), 'evil name x')
  assert.equal(await rename('   '), 'Player')
  assert.equal(await rename('sam@example.com'), 'Player')
  assert.equal(await rename('Zoë 李'), 'Zoë 李')
  assert.equal(await rename('Sam'), 'Sam')

  // A registered player still does all three.
  const [renamed] = await world.as(outsider,
    `update public.profiles set public_player_id = 'OLIVIA2' where id = $1 returning public_player_id`, [outsider.id])
  assert.equal(renamed.public_player_id, 'OLIVIA2')
})

test('search finds registered players and guests but never anonymous players', async () => {
  const other = await world.table(host)
  const find = async (query) => (await world.as(host,
    'select kind, display_name from public.search_addable_profiles($1, $2)', [query, other.id]))
  assert.deepEqual(await find('Sam'), [])
  assert.deepEqual(await find('Marc'), [{ kind: 'player', display_name: 'Marcus' }])
  assert.deepEqual(await find('Gret'), [{ kind: 'guest', display_name: 'Greta' }])
  await assert.rejects(world.as(outsider,
    'select * from public.search_addable_profiles($1, $2)', ['Marcus', other.id]), /Join this game/)
})

test('registered players keep what they had', async () => {
  assert.equal((await world.as(outsider, 'select id from public.guest_profiles')).length, 1)
  const [token] = await world.as(outsider,
    `insert into public.push_tokens (token, user_id) values ('phone', $1) returning token`, [outsider.id])
  assert.equal(token.token, 'phone')
  assert.deepEqual(await world.as(outsider, 'select id from public.game_sessions'), [])
  assert.deepEqual(await world.as(outsider, 'select id from public.session_scores'), [])
})

test('someone with no token at all gets nothing', async () => {
  assert.deepEqual(await world.as(null, 'select id from public.profiles'), [])
  await assert.rejects(world.sit(null, game.code), DENIED)
  await assert.rejects(world.rpc(null, 'is_anonymous_caller()'), DENIED)
})

test('five wrong passwords an hour stop the caller, ten a day protect the account', async () => {
  const guess = (who, session, password) =>
    world.rpc(who, 'add_player_to_session_verified($1, $2, $3)', [session.id, member.id, password])

  const first = await world.table(host)
  for (let attempt = 0; attempt < 5; attempt += 1) assert.equal(await guess(host, first, 'wrong'), null)
  // Used up, so even the right password is not compared.
  await assert.rejects(guess(host, first, 'correct horse'), { code: 'VSLIM' })

  const second = await world.table(outsider)
  for (let attempt = 0; attempt < 5; attempt += 1) assert.equal(await guess(outsider, second, 'wrong'), null)
  const fresh = await world.person('Freya')
  await assert.rejects(guess(fresh, await world.table(fresh), 'correct horse'), { code: 'VSLIM' })
})

test('an old build can still add a player by password until that is retired', async () => {
  const friend = await world.person('Theo', { password: 'right' })
  const adder = await world.person('Ada')
  const table = await world.table(adder)
  const added = await world.rpc(adder, 'add_player_to_session_verified($1, $2, $3)', [table.id, friend.id, 'right'])
  assert.equal(added.display_name, 'Theo')

  const { readFile } = await import('node:fs/promises')
  await world.applySql(await readFile(
    new URL('../migrations-later/retire_add_player_password.sql', import.meta.url), 'utf8'))
  await assert.rejects(world.rpc(adder, 'add_player_to_session_verified($1, $2, $3)',
    [table.id, member.id, 'correct horse']), /no longer available/)
})

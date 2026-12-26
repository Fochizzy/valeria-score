// Joining by code, the limits on it, and what happens to anonymous seats
// from the first scan to the finished game, an upgrade and the clean-up.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { openDatabase } from './database.js'

let world, host

before(async () => {
  world = await openDatabase()
  host = await world.person('Hannah', { playerId: 'HANNAH' })
})
after(() => world?.close())

const browserPlayer = () => world.person('', { anonymous: true })

test('one call names and seats a browser player, and calling it again changes nothing', async () => {
  const game = await world.table(host)
  const sam = await browserPlayer()
  const expected = { id: game.id, join_code: game.code, created_by: host.id, display_name: 'Sam' }
  assert.deepEqual(await world.sit(sam, ` ${game.code.toLowerCase()} `, '  Sam '), { ...expected, joined: true })
  assert.deepEqual(await world.sit(sam, game.code, 'Sam'), { ...expected, joined: false })
  assert.deepEqual(await world.sit(sam, game.code, null), { ...expected, joined: false })
  assert.deepEqual(await world.sit(sam, game.code, 'Sammy'), { ...expected, joined: false, display_name: 'Sammy' })
  const { rows } = await world.db.query(
    'select count(*)::int as seats from public.session_players where session_id = $1 and user_id = $2',
    [game.id, sam.id])
  assert.equal(rows[0].seats, 1)
})

test('it works before the profile row exists, and with no name', async () => {
  const game = await world.table(host)
  const late = await browserPlayer()
  await world.db.query('delete from public.profiles where id = $1', [late.id])
  assert.equal((await world.sit(late, game.code, '')).display_name, 'Player')
})

test('a registered player keeps their name; a blank one is filled in', async () => {
  const game = await world.table(host, 5)
  const marcus = await world.person('Marcus')
  assert.equal((await world.sit(marcus, game.code, 'Hacker')).display_name, 'Marcus')
  const blank = await world.person('')
  assert.equal((await world.sit(blank, game.code, 'Bea')).display_name, 'Bea')
  assert.equal((await world.sit(blank, game.code, 'Changed')).display_name, 'Bea')
})

test('join_session_by_code still returns exactly what released builds read', async () => {
  const game = await world.table(host)
  const marcus = await world.person('Marcus')
  assert.deepEqual(await world.rpc(marcus, 'join_session_by_code($1)', [game.code]),
    { id: game.id, join_code: game.code, created_by: host.id })
  assert.equal(await world.rpc(marcus, 'join_session_by_code($1)', ['QQQQQQ']), null)
  await assert.rejects(world.rpc(marcus, 'join_session_by_code($1)', ['QQ']), /6-character/)
})

test('a table stops at five seats, guests and added players included', async () => {
  const game = await world.table(host, 5)
  const players = []
  for (let index = 0; index < 3; index += 1) {
    const player = await browserPlayer()
    players.push(player)
    await world.sit(player, game.code, `P${index}`)
  }
  const { rows: [guest] } = await world.db.query(
    `insert into public.guest_profiles (display_name, owner_user_id) values ('G', $1) returning id`, [host.id])
  await world.save(host, game.id, 1, { guest_profile_id: guest.id, guest_entry_id: guest.id, player_name: 'G' })

  const sixth = await browserPlayer()
  await assert.rejects(world.sit(sixth, game.code, 'Six'), { code: 'VSFUL' })
  await assert.rejects(world.rpc(sixth, 'join_session_by_code($1)', [game.code]), { code: 'VSFUL' })
  assert.equal((await world.sit(players[0], game.code)).joined, false)

  // The host clears a seat, and the next person fits.
  await world.rpc(host, 'remove_player_from_session($1, $2)', [game.id, players[2].id])
  assert.equal((await world.sit(sixth, game.code, 'Six')).joined, true)
  assert.deepEqual(await world.as(players[2], 'select id from public.game_sessions where id = $1', [game.id]), [])
})

test('only the host removes players, never themselves, and not from a finished game', async () => {
  const game = await world.table(host, 2)
  const sam = await browserPlayer()
  const outsider = await world.person('Olivia')
  await world.sit(sam, game.code, 'Sam')
  const remove = (who, target) => world.rpc(who, 'remove_player_from_session($1, $2)', [game.id, target.id])
  await assert.rejects(remove(sam, host), { code: '42501' })
  await assert.rejects(remove(outsider, sam), { code: '42501' })
  await assert.rejects(remove(host, host), /cannot be removed/)
  await world.save(sam, game.id, 10)
  await world.save(host, game.id, 20)
  await world.rpc(host, 'finish_game($1)', [game.id])
  await assert.rejects(remove(host, sam), { code: 'VSFIN' })
})

test('an extra empty seat blocks the finish until the host removes it', async () => {
  const game = await world.table(host, 2)
  const sam = await browserPlayer()
  const privateTab = await browserPlayer()
  await world.sit(sam, game.code, 'Sam')
  await world.sit(privateTab, game.code, 'Sam')
  await world.save(sam, game.id, 10)
  await world.save(host, game.id, 20)
  await assert.rejects(world.rpc(host, 'finish_game($1)', [game.id]), /Every player must save/)
  await world.rpc(host, 'remove_player_from_session($1, $2)', [game.id, privateTab.id])
  await world.rpc(host, 'finish_game($1)', [game.id])
})

test('ten wrong codes stop a user; the right code does not help until later', async () => {
  const game = await world.table(host)
  const guesser = await browserPlayer()
  for (let attempt = 0; attempt < 10; attempt += 1) {
    assert.equal(await world.sit(guesser, `XX${1000 + attempt}`, 'x'), null)
  }
  await assert.rejects(world.sit(guesser, game.code, 'x'), { code: 'VSLIM' })
  await assert.rejects(world.rpc(guesser, 'join_session_by_code($1)', [game.code]), { code: 'VSLIM' })

  await world.db.query(`update private.attempt_log set created_at = now() - interval '11 minutes'`)
  assert.equal((await world.sit(guesser, game.code, 'x')).joined, true)
})

test('fresh anonymous users behind one address share a limit; other addresses do not', async () => {
  const game = await world.table(host)
  const address = { 'cf-connecting-ip': '203.0.113.9' }
  for (let person = 0; person < 10; person += 1) {
    const guesser = await browserPlayer()
    for (let attempt = 0; attempt < 10; attempt += 1) {
      await world.sit(guesser, `YY${person}${100 + attempt}`, 'x', address)
    }
  }
  const next = await browserPlayer()
  await assert.rejects(world.sit(next, game.code, 'x',
    { ...address, 'x-forwarded-for': '198.51.100.1' }), { code: 'VSLIM' })
  assert.equal((await world.sit(next, game.code, 'x', { 'cf-connecting-ip': '198.51.100.7' })).joined, true)

  const { rows } = await world.db.query(`select distinct actor from private.attempt_log where bucket = 'join-code:address'`)
  assert.ok(rows.every((row) => /^[0-9a-f]{64}$/.test(row.actor)))
})

test('a game with browser players finishes, keeps their names, and leaves them off the leaderboards', async () => {
  const game = await world.table(host, 2)
  const sam = await browserPlayer()
  await world.sit(sam, game.code, 'Sam the Swift')
  await world.save(sam, game.id, 90)
  await world.save(host, game.id, 60)
  await world.rpc(host, 'finish_game($1)', [game.id])

  const seats = await world.as(host,
    `select recap_player_name, placement, included_in_stats from public.session_scores
     where session_id = $1 order by placement`, [game.id])
  assert.deepEqual(seats, [
    { recap_player_name: 'Sam the Swift', placement: 1, included_in_stats: true },
    { recap_player_name: 'Hannah', placement: 2, included_in_stats: true },
  ])
  // Scanning again after the finish still opens the table; a newcomer is refused.
  assert.equal((await world.sit(sam, game.code)).joined, false)
  await assert.rejects(world.sit(await browserPlayer(), game.code, 'Late'), { code: 'VSFIN' })

  const names = await world.as(host, 'select player_name from public.player_global_stats')
  assert.ok(names.some((row) => row.player_name === 'Hannah'))
  assert.ok(!names.some((row) => row.player_name === 'Sam the Swift'))
  const [duke] = await world.as(host,
    `select games_played, best_score, most_wins_player_name, best_avg_player_name
     from public.duke_global_stats where duke_slug = 'waybright_the_wise'`)
  assert.equal(duke.best_score, 90)
  assert.equal(duke.most_wins_player_name, 'Hannah')
  assert.equal(duke.best_avg_player_name, 'Hannah')

  // Making an account keeps the user id: same seat, and now a leaderboard
  // name, from the moment they choose a Player ID.
  await world.db.query('update auth.users set is_anonymous = false where id = $1', [sam.id])
  const upgraded = { ...sam, anonymous: false }
  await world.as(upgraded, `update public.profiles set public_player_id = 'SAM' where id = $1`, [sam.id])
  const after = await world.as(upgraded, `select wins from public.player_global_stats where public_player_id = 'SAM'`)
  assert.deepEqual(after, [{ wins: 1 }])
  assert.equal((await world.as(upgraded, 'select id from public.session_scores where owner_user_id = $1', [sam.id])).length, 1)
  await world.table(upgraded)
})

test('a duke only browser players have used shows no player name', async () => {
  const game = await world.table(host, 2)
  const sam = await browserPlayer()
  await world.sit(sam, game.code, 'Sam')
  await world.save(sam, game.id, 90, { duke_slug: 'gurika_the_guardian' })
  await world.save(host, game.id, 60)
  await world.rpc(host, 'finish_game($1)', [game.id])
  const [duke] = await world.as(host,
    `select games_played, most_wins_player_name, most_wins_player_key from public.duke_global_stats
     where duke_slug = 'gurika_the_guardian'`)
  assert.deepEqual(duke, { games_played: 1, most_wins_player_name: null, most_wins_player_key: null })
})

test('the clean-up removes only anonymous users who went quiet', async () => {
  const game = await world.table(host, 2)
  const open = await world.table(host, 5)
  const played = await browserPlayer()
  const quiet = await browserPlayer()
  const returning = await browserPlayer()
  const registered = await world.person('Rita')
  await world.sit(played, game.code, 'Pat')
  await world.save(played, game.id, 10)
  await world.save(host, game.id, 20)
  await world.rpc(host, 'finish_game($1)', [game.id])
  for (const who of [quiet, returning, registered]) await world.sit(who, open.code, 'Q')
  await world.save(quiet, open.id, 5)

  const old = [played, quiet, returning, registered].map((who) => who.id)
  await world.db.query(`update auth.users set created_at = now() - interval '40 days' where id = any($1)`, [old])
  await world.db.query('insert into auth.sessions (user_id) values ($1)', [returning.id])

  const purge = async (sql) => (await world.db.query(`select public.purge_stale_anonymous_users(${sql}) as n`)).rows[0].n
  assert.equal(await purge(''), 1)
  const left = async () => (await world.db.query('select id from auth.users where id = any($1)', [old])).rows.map((row) => row.id)
  assert.ok(!(await left()).includes(quiet.id))
  assert.equal((await left()).length, 3)
  assert.equal((await world.db.query('select count(*)::int as n from public.session_scores where session_id = $1', [open.id])).rows[0].n, 0)

  assert.equal(await purge('30, 30'), 1)
  const [seat] = await world.as(host,
    `select recap_player_name, owner_user_id, included_in_stats, placement from public.session_scores
     where session_id = $1 and placement = 2`, [game.id])
  assert.deepEqual(seat, { recap_player_name: 'Pat', owner_user_id: null, included_in_stats: false, placement: 2 })
  // Reopening and finishing still works around the seat nobody owns.
  await world.rpc(host, 'reopen_finished_game($1)', [game.id])
  await world.as(host, 'update public.session_scores set confirmed_revision = 2 where session_id = $1 and owner_user_id = $2', [game.id, host.id])
  await world.rpc(host, 'finish_game($1)', [game.id])

  for (const who of [host, returning]) {
    await assert.rejects(world.rpc(who, 'purge_stale_anonymous_users()'), { code: '42501' })
  }
})

// The rollout in docs/database-hardening-2026-12.md, one stage at a time:
// production before 2026-12-26, then the two session access migrations, then
// the ones for anonymous sign-in. Each stage runs the calls the app released
// at that time makes.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { openDatabase } from './database.js'
import { LAST_BEFORE_ANONYMOUS_PLAYERS, productionOrder } from './replay-score-migrations.js'

/** Create, join, add a guest, score, finish, reopen: what the app sends. */
async function playAGame(world) {
  const host = await world.person('Hannah')
  const player = await world.person('Marcus')

  // lib/create-session.ts looks for the code, inserts, and reads back.
  assert.deepEqual(await world.as(host, `select id from public.game_sessions where join_code = 'NEWONE'`), [])
  const game = await world.table(host, 3)
  assert.equal((await world.as(host, 'select id from public.session_players where session_id = $1', [game.id])).length, 1)
  await world.as(host, 'update public.game_sessions set expected_player_count = 3 where id = $1 returning id', [game.id])

  // lib/sessions.ts: ensureProfileRow, then the join.
  assert.equal((await world.as(player, 'select id from public.profiles where id = $1', [player.id])).length, 1)
  const joined = await world.rpc(player, 'join_session_by_code($1)', [game.code])
  assert.deepEqual(joined, { id: game.id, join_code: game.code, created_by: host.id })

  // Compare on both phones.
  for (const who of [host, player]) {
    assert.equal((await world.as(who, 'select id from public.game_sessions where id = $1', [game.id])).length, 1)
    assert.equal((await world.as(who, 'select user_id from public.session_players where session_id = $1', [game.id])).length, 2)
    assert.equal((await world.as(who, 'select id from public.profiles where id = any($1)', [[host.id, player.id]])).length, 2)
  }

  const [guest] = await world.as(host,
    `insert into public.guest_profiles (display_name, public_player_id, owner_user_id)
     values ('Greta', $2, $1) returning id`, [host.id, `G${randomUUID().slice(0, 8)}`])
  await world.save(host, game.id, 30, { guest_profile_id: guest.id, guest_entry_id: randomUUID(), player_name: 'Greta' })
  await world.save(host, game.id, 50)
  const [seat] = await world.save(player, game.id, 40)
  await world.as(player, `update public.session_scores set score_total = 45, draft_inputs = null
    where id = $1 and game_locked is not true returning id`, [seat.id])

  await world.rpc(host, 'finish_game($1)', [game.id])
  const result = await world.as(player,
    'select score_total from public.session_scores where session_id = $1 order by placement', [game.id])
  assert.deepEqual(result.map((row) => row.score_total), [50, 45, 30])
  await world.rpc(host, 'reopen_finished_game($1)', [game.id])
  await world.rpc(player, 'leave_game($1)', [game.id])
  return { host, player, game }
}

test('the 2026-12-26 migrations apply in order, and the app works at each stage', async () => {
  const world = await openDatabase({ through: LAST_BEFORE_ANONYMOUS_PLAYERS })
  try {
    const before = await playAGame(world)
    const outsider = await world.person('Olivia')
    // The gap the first of them closes.
    assert.ok((await world.as(outsider, 'select id from public.game_sessions')).length > 0)

    const order = await productionOrder()
    const added = order.slice(order.findIndex((name) => name.endsWith(LAST_BEFORE_ANONYMOUS_PLAYERS)) + 1)
    assert.match(added[0], /scope_session_rls_to_members/)
    assert.match(added[1], /require_guest_claim_code/)

    await world.apply(added[0])
    await world.apply(added[1])
    await playAGame(world)
    assert.deepEqual(await world.as(outsider, 'select id from public.game_sessions'), [])
    assert.equal((await world.as(before.host, 'select id from public.game_sessions where id = $1', [before.game.id])).length, 1)

    for (const name of added.slice(2)) {
      await world.apply(name)
      await playAGame(world)
    }
  } finally {
    await world.close()
  }
})

test('the anonymous-user migration refuses to run before the two access ones', async () => {
  const world = await openDatabase({ through: LAST_BEFORE_ANONYMOUS_PLAYERS })
  try {
    const order = await productionOrder()
    const find = (suffix) => order.find((name) => name.endsWith(suffix))
    await assert.rejects(world.apply(find('_restrict_anonymous_users.sql')), /scope_session_rls_to_members first/)
    await world.apply(find('_scope_session_rls_to_members.sql'))
    await assert.rejects(world.apply(find('_restrict_anonymous_users.sql')), /require_guest_claim_code first/)
  } finally {
    await world.close()
  }
})

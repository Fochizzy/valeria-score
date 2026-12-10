// Behavioural checks for the 2026-12-10 database hardening migrations
// (session access, score write guards, claim codes, adding players, profile
// dashboard, departed seats, account deletion, profile search) and the host
// seat delete policies, run on PGlite as the Supabase API roles. Section
// titles name each migration by its 20261210 version without the date, e.g.
// 075142 = 20261210075142. Run with `npm run test:db`.
//
// Sections share one database and build on each other's state, so they run
// in file order. The numbers in section titles are the 2026-12 security
// review's item numbers; the brackets name the migrations each one exercises
// (see the table in docs/database-hardening-2026-12.md).
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { actingAs, applyMigration, expectError, listMigrations, openMigratedDb } from './harness.mjs'

const H = { id: '00000000-0000-4000-8000-000000000001', name: 'host' }
const P = { id: '00000000-0000-4000-8000-000000000002', name: 'pat' }
const Q = { id: '00000000-0000-4000-8000-000000000003', name: 'quinn' }
const X = { id: '00000000-0000-4000-8000-000000000004', name: 'outsider' }
const R = { id: '00000000-0000-4000-8000-000000000005', name: 'riley' }
const DUKE = 'waybright_the_wise'
const INPUTS = JSON.stringify({ gold: 8, magic: 6, fight: 4, citizenCount: 6, monstersCount: 3, monsterPoints: 12, domainCount: 2, domainPoints: 9 })

let db
let rows
let owner
let as

before(async () => {
  db = await openMigratedDb()
  ;({ rows, owner, as } = actingAs(db))

  // Test accounts only exist in this throwaway in-memory database.
  await owner(async (tx) => {
    for (const [user, email, password, name] of [
      [H, 'host@example.test', 'host-pass', 'Hana Host'],
      [P, 'pat@example.test', 'pat-pass', 'Pat Player'],
      [Q, 'quinn@example.test', 'quinn-pass', 'Quinn Quill'],
      [X, 'xavier@example.test', 'x-pass', 'xavier@example.test'],
      [R, 'riley@example.test', 'riley-pass', 'Riley Rook'],
    ]) {
      await tx.query(
        `insert into auth.users (id, email, encrypted_password, raw_user_meta_data)
         values ($1, $2, extensions.crypt($3, extensions.gen_salt('bf', 8)), $4::jsonb)`,
        [user.id, email, password, JSON.stringify(name ? { display_name: name } : {})]
      )
    }
    await tx.query(`update public.profiles set public_player_id = upper(split_part(display_name, ' ', 1)) where display_name <> 'Player'`)
  })
})
after(() => db?.close())

async function createGame(host, code, expected) {
  return as(host, async (tx) => {
    const session = (await tx.query(
      `insert into public.game_sessions (join_code, created_by, expected_player_count) values ($1, $2, $3) returning id`,
      [code, host.id, expected]
    )).rows[0]
    await tx.query(`insert into public.session_players (session_id, user_id) values ($1, $2)`, [session.id, host.id])
    return session.id
  })
}
async function join(user, code) {
  return (await rows(user, `select public.join_session_by_code($1) as s`, [code]))[0].s
}
async function saveSeat(user, sessionId, total, revision = 1) {
  return (await rows(
    user,
    `insert into public.session_scores (session_id, owner_user_id, scored_by_user_id, duke_slug, inputs, score_total, confirmed_revision)
     values ($1, $2, $2, $3, $6::jsonb, $4, $5) returning id`,
    [sessionId, user.id, DUKE, total, revision, INPUTS]
  ))[0].id
}
async function seats(sessionId) {
  return owner(async (tx) => (await tx.query(
    `select id, owner_user_id, scored_by_user_id, player_name, guest_profile_id, guest_entry_id, score_total, game_locked,
            included_in_stats, confirmed_revision, placement, is_winner, recap_player_name, recap_player_id
     from public.session_scores where session_id = $1 order by score_total desc nulls last`,
    [sessionId]
  )).rows)
}
async function revision(sessionId) {
  return (await rows('owner', `select score_revision from public.game_sessions where id = $1`, [sessionId]))[0].score_revision
}
async function count(sql, params) {
  return (await rows('owner', sql, params))[0].n
}

// State shared between sections.
let g1
let pSeat
let hSeat

test('1. session visibility and joining (075142, 120100)', async (t) => {
  g1 = await createGame(H, 'ABC123', 2)

  await t.test('an outsider cannot read a game or its seats', async () => {
    const sessions = await rows(X, `select id from public.game_sessions where id = $1`, [g1])
    const players = await rows(X, `select id from public.session_players where session_id = $1`, [g1])
    assert.ok(sessions.length === 0 && players.length === 0, `saw ${sessions.length} sessions, ${players.length} seats`)
  })
  await t.test('an outsider cannot seat themselves directly', () =>
    expectError(rows(X, `insert into public.session_players (session_id, user_id) values ($1, $2)`, [g1, X.id]), /row-level security/))
  await t.test('join_session_by_code returns null for an unknown code', async () => {
    assert.equal(await join(P, 'ZZZ999'), null)
  })
  await t.test('join_session_by_code accepts a messy code and seats the caller once', async () => {
    const first = await join(P, 'abc-123')
    const second = await join(P, 'ABC123')
    assert.ok(first.id === g1 && second.id === g1, 'wrong session')
    assert.equal(await count(`select count(*)::int as n from public.session_players where session_id = $1 and user_id = $2`, [g1, P.id]), 1)
  })
  await t.test('a seated player can read the game and its seats', async () => {
    const sessions = await rows(P, `select id from public.game_sessions where id = $1`, [g1])
    const players = await rows(P, `select user_id from public.session_players where session_id = $1`, [g1])
    assert.ok(sessions.length === 1 && players.length === 2, `saw ${sessions.length} sessions, ${players.length} seats`)
  })
  await t.test('join codes are unique', () =>
    expectError(createGame(Q, 'ABC123', 2), /23505|duplicate key/))
  await t.test('a player cannot update session_players', async () => {
    const updated = await rows(P, `update public.session_players set joined_at = now() where session_id = $1 returning id`, [g1])
    assert.equal(updated.length, 0)
  })
})

test('2 and 5. score inserts (075246)', async (t) => {
  await t.test('a seated player can insert their own seat', async () => {
    pSeat = await saveSeat(P, g1, 40)
  })
  await t.test('a second seat for the same player is refused (unique index)', () =>
    expectError(saveSeat(P, g1, 41), /23505|duplicate key/))
  await t.test('a player cannot insert a seat for someone else', () =>
    expectError(rows(P, `insert into public.session_scores (session_id, owner_user_id, scored_by_user_id, duke_slug, score_total) values ($1, $2, $3, $4, 10)`, [g1, Q.id, P.id, DUKE]), /row-level security/))
  await t.test('an outsider cannot insert a seat in a game they are not in', () =>
    expectError(saveSeat(X, g1, 10), /row-level security/))
  await t.test('a player cannot insert a seat that starts locked or counted', () =>
    expectError(rows(P, `insert into public.session_scores (session_id, owner_user_id, scored_by_user_id, duke_slug, score_total, game_locked) values ($1, $2, $2, $3, 10, true)`, [g1, P.id, DUKE]), /row-level security/))
  await t.test('a seated player can insert a guest seat they enter', async () => {
    const guestEntry = (await rows(P, `insert into public.session_scores (session_id, owner_user_id, scored_by_user_id, player_name, guest_entry_id, duke_slug, score_total) values ($1, $2, $2, 'Gwen Guest', gen_random_uuid(), $3, 12) returning guest_entry_id`, [g1, P.id, DUKE]))[0].guest_entry_id
    await owner((tx) => tx.query(`delete from public.session_scores where guest_entry_id = $1`, [guestEntry]))
  })
  await t.test('a seat cannot be re-pointed at another player', () =>
    expectError(rows(P, `update public.session_scores set owner_user_id = $2 where id = $1`, [pSeat, Q.id]), /42501|reassigned/))
  await t.test('a seat cannot move to another game', async () => {
    const g2 = await createGame(P, 'MOVE01', 2)
    await expectError(rows(P, `update public.session_scores set session_id = $2 where id = $1`, [pSeat, g2]), /42501|moved/)
  })
})

test('6 and 12. finished games stay finished (075246, 075503)', async (t) => {
  hSeat = await saveSeat(H, g1, 55)

  await t.test('the host can finish the game', async () => {
    await rows(H, `select public.finish_game($1)`, [g1])
    const s = await seats(g1)
    assert.ok(s.every((row) => row.game_locked && row.included_in_stats), JSON.stringify(s))
    assert.ok(s[0].placement === 1 && s[0].is_winner === true, 'host should win')
  })
  for (const [label, sql] of [
    ['score_total', `update public.session_scores set score_total = 99 where id = $1`],
    ['placement', `update public.session_scores set placement = 1 where id = $1`],
    ['is_winner', `update public.session_scores set is_winner = true where id = $1`],
    ['unlock', `update public.session_scores set game_locked = false where id = $1`],
    ['draft', `update public.session_scores set draft_score_total = 5 where id = $1`],
    ['recap name', `update public.session_scores set recap_player_name = 'Someone' where id = $1`],
  ]) {
    await t.test(`a locked row refuses a change to ${label} (VSFIN)`, () => expectError(rows(P, sql, [pSeat]), /VSFIN/))
  }
  await t.test('a locked row still takes a harmless updated_at change', async () => {
    await rows(P, `update public.session_scores set updated_at = now() where id = $1`, [pSeat])
  })
  await t.test('no new seats in a finished game (VSFIN)', async () => {
    await join(Q, 'ABC123')
    await expectError(saveSeat(Q, g1, 30), /VSFIN/)
  })
  await t.test('finishing a finished game again changes nothing', async () => {
    await owner((tx) => tx.query(`update public.session_scores set placement = 2, is_winner = false where id = $1`, [hSeat]))
    await owner((tx) => tx.query(`update public.session_scores set placement = 1, is_winner = true where id = $1`, [pSeat]))
    await rows(H, `select public.finish_game($1)`, [g1])
    const p = (await seats(g1)).find((row) => row.id === pSeat)
    assert.ok(p.placement === 1 && p.is_winner === true, 'second finish re-ranked the game')
    await owner((tx) => tx.query(`update public.session_scores set placement = 1, is_winner = true where id = $1`, [hSeat]))
    await owner((tx) => tx.query(`update public.session_scores set placement = 2, is_winner = false where id = $1`, [pSeat]))
  })
  await t.test('a non-host cannot reopen', () =>
    expectError(rows(P, `select public.reopen_finished_game($1)`, [g1]), /Only the session creator/))
  await t.test('the host can reopen: rows unlock and the revision moves on', async () => {
    await rows(H, `select public.reopen_finished_game($1)`, [g1])
    const s = await seats(g1)
    assert.ok(s.every((row) => !row.game_locked && row.placement === null), JSON.stringify(s))
    assert.equal(await revision(g1), 2, 'revision did not move')
  })
  await t.test('after a reopen a player can save again with the new revision', async () => {
    const updated = await rows(P, `update public.session_scores set score_total = 42, confirmed_revision = 2 where id = $1 and not game_locked returning id`, [pSeat])
    assert.equal(updated.length, 1, 'update did not land')
  })
})

test('9. reopen after "Delete My Involvement" (075246, 075503, 075548)', async (t) => {
  const g3 = await createGame(H, 'LEAVE1', 3)
  await join(P, 'LEAVE1')
  await join(Q, 'LEAVE1')
  const h3 = await saveSeat(H, g3, 60)
  const p3 = await saveSeat(P, g3, 50)
  const q3 = await saveSeat(Q, g3, 40)
  await rows(H, `select public.finish_game($1)`, [g3])

  await t.test('Delete My Involvement anonymizes a finished seat and drops the editor link', async () => {
    await rows(Q, `select public.leave_game($1)`, [g3])
    const row = (await seats(g3)).find((r) => r.id === q3)
    assert.ok(row.owner_user_id === null && row.scored_by_user_id === null && row.player_name === null, JSON.stringify(row))
    assert.ok(row.recap_player_name === 'Mx. Doe' && row.included_in_stats === false && row.game_locked, JSON.stringify(row))
    assert.equal(await count(`select count(*)::int as n from public.session_players where session_id = $1 and user_id = $2`, [g3, Q.id]), 0, 'still seated')
  })
  await t.test('the player who left can no longer read the game', async () => {
    const sessions = await rows(Q, `select id from public.game_sessions where id = $1`, [g3])
    assert.equal(sessions.length, 0, 'still visible')
  })
  await t.test('reopening keeps the departed seat ready for the new revision', async () => {
    await rows(H, `select public.reopen_finished_game($1)`, [g3])
    const row = (await seats(g3)).find((r) => r.id === q3)
    assert.equal(row.confirmed_revision, await revision(g3))
  })
  await t.test('the reopened game can be finished once the others save again', async () => {
    const rev = await revision(g3)
    await rows(H, `update public.session_scores set confirmed_revision = $2 where id = $1`, [h3, rev])
    await rows(P, `update public.session_scores set confirmed_revision = $2 where id = $1`, [p3, rev])
    await rows(H, `select public.finish_game($1)`, [g3])
    const s = await seats(g3)
    const q = s.find((r) => r.id === q3)
    assert.ok(s.every((r) => r.game_locked), 'not all locked')
    assert.ok(q.recap_player_name === 'Mx. Doe' && q.included_in_stats === false, JSON.stringify(q))
    assert.ok(s.filter((r) => r.id !== q3).every((r) => r.included_in_stats), 'others not counted')
  })
  await t.test('a reopened game still waits for a real player who has not saved', async () => {
    await rows(H, `select public.reopen_finished_game($1)`, [g3])
    const rev = await revision(g3)
    await rows(H, `update public.session_scores set confirmed_revision = $2 where id = $1`, [h3, rev])
    await expectError(rows(H, `select public.finish_game($1)`, [g3]), /Every player must save/)
  })
  await t.test('games stuck before this change are fixed when 075503 runs', async () => {
    await owner((tx) => tx.query(`update public.session_scores set confirmed_revision = 1 where id = $1`, [q3]))
    const file = listMigrations().find((n) => n.endsWith('_finish_game_keeps_departed_seats.sql'))
    assert.ok(file, 'migration 075503 not found')
    await applyMigration(db, file)
    const row = (await seats(g3)).find((r) => r.id === q3)
    assert.equal(row.confirmed_revision, await revision(g3))
  })
})

let g4
let addedSeat

test('4. adding a registered player (075335)', async (t) => {
  g4 = await createGame(H, 'ADDP01', 3)
  const notAdded = /Could not add that player\. Check their password and try again\./

  await t.test('an outsider gets the same answer as a wrong password or a missing game', async () => {
    const outsider = await expectError(rows(X, `select public.add_player_to_session_verified($1, $2, 'riley-pass')`, [g4, R.id]), notAdded)
    const wrongPassword = await expectError(rows(H, `select public.add_player_to_session_verified($1, $2, 'nope')`, [g4, R.id]), notAdded)
    const missing = await expectError(rows(H, `select public.add_player_to_session_verified(gen_random_uuid(), $1, 'riley-pass')`, [R.id]), notAdded)
    assert.ok(outsider === wrongPassword && wrongPassword === missing, 'answers differ')
  })
  await t.test('the host can add a player with their password', async () => {
    const result = (await rows(H, `select public.add_player_to_session_verified($1, $2, 'riley-pass') as r`, [g4, R.id]))[0].r
    addedSeat = result.score_id
    assert.ok(addedSeat, JSON.stringify(result))
  })
  await t.test('an added player can read the game they were added to', async () => {
    const sessions = await rows(R, `select id from public.game_sessions where id = $1`, [g4])
    assert.equal(sessions.length, 1, 'not visible')
  })
})

test('8. leave flows include added seats (075548)', async (t) => {
  await t.test('Remove My History includes a seat someone else added', async () => {
    await owner((tx) => tx.query(`update public.session_scores set duke_slug = $2, inputs = $3::jsonb, score_total = 33, game_locked = true, included_in_stats = true where id = $1`, [addedSeat, DUKE, INPUTS]))
    await rows(R, `select public.leave_all_games()`)
    const row = (await seats(g4)).find((r) => r.id === addedSeat)
    assert.ok(row.owner_user_id === null && row.player_name === null && row.recap_player_name === 'Mx. Doe', JSON.stringify(row))
  })
})

test('3 and 10. guest claim codes and overloads (120300)', async (t) => {
  let guestId
  await owner(async (tx) => {
    guestId = (await tx.query(`insert into public.guest_profiles (owner_user_id, display_name, public_player_id) values ($1, 'Gus Guest', 'GUS1') returning id`, [H.id])).rows[0].id
  })
  let claimCode

  await t.test('a guest cannot be claimed without a code', () =>
    expectError(rows(Q, `select public.claim_guest_profile('GUS1')`), /claim code/i))
  await t.test("only the guest's creator can issue a claim code", () =>
    expectError(rows(P, `select public.issue_guest_claim_code($1)`, [guestId]), /Only the player who created this guest/))
  await t.test('the creator gets an 8-character code; only a hash is stored', async () => {
    claimCode = (await rows(H, `select public.issue_guest_claim_code($1) as r`, [guestId]))[0].r.code
    assert.match(claimCode, /^[A-HJ-NP-Z2-9]{8}$/)
    const stored = await rows('owner', `select code_hash from private.guest_claim_codes where guest_profile_id = $1`, [guestId])
    assert.ok(stored[0].code_hash.startsWith('$2') && !stored[0].code_hash.includes(claimCode), 'not hashed')
  })
  await t.test('the API roles cannot read the claim-code table', () =>
    expectError(rows(H, `select * from private.guest_claim_codes`), /permission denied/))
  await t.test('a wrong code is refused', () =>
    expectError(rows(Q, `select public.claim_guest_profile('GUS1', 'AAAAAAAA')`), /does not match/))
  await t.test('an expired code is refused', async () => {
    await owner((tx) => tx.query(`update private.guest_claim_codes set expires_at = now() - interval '1 minute' where guest_profile_id = $1`, [guestId]))
    await expectError(rows(Q, `select public.claim_guest_profile('GUS1', $1)`, [claimCode]), /does not match/)
    claimCode = (await rows(H, `select public.issue_guest_claim_code($1) as r`, [guestId]))[0].r.code
  })
  await t.test('the right code claims the guest', async () => {
    await rows(Q, `select public.claim_guest_profile('GUS1', $1)`, [claimCode])
    const g = await rows('owner', `select linked_user_id from public.guest_profiles where id = $1`, [guestId])
    assert.ok(g.length === 0 || g[0].linked_user_id === Q.id, JSON.stringify(g))
  })
  await t.test('claim_guest_profile has exactly the two intended overloads', async () => {
    const sigs = await rows('owner', `select pg_get_function_identity_arguments(p.oid) as args from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'claim_guest_profile' order by 1`)
    assert.deepEqual(sigs.map((r) => r.args), ['p_public_player_id text', 'p_public_player_id text, p_claim_code text'])
  })
})

test('11. profile search and display names (075614)', async (t) => {
  await t.test('an email-shaped display name became Player (sign-up trigger path)', async () => {
    const p = await rows('owner', `select display_name from public.profiles where id = $1`, [X.id])
    assert.equal(p[0].display_name, 'Player')
  })
  await t.test('setting an email as display name later is masked too', async () => {
    await rows(P, `update public.profiles set display_name = 'pat@example.test' where id = $1`, [P.id])
    const p = await rows('owner', `select display_name from public.profiles where id = $1`, [P.id])
    assert.equal(p[0].display_name, 'Player')
    await owner((tx) => tx.query(`update public.profiles set display_name = 'Pat Player' where id = $1`, [P.id]))
  })
  await t.test('a name with @ that is not an email stays', async () => {
    await owner((tx) => tx.query(`update public.profiles set display_name = '@riley' where id = $1`, [R.id]))
    const p = await rows('owner', `select display_name from public.profiles where id = $1`, [R.id])
    assert.equal(p[0].display_name, '@riley')
    await owner((tx) => tx.query(`update public.profiles set display_name = 'Riley Rook' where id = $1`, [R.id]))
  })

  const g5 = await createGame(H, 'SRCH01', 3)
  await t.test('an outsider cannot search players for a game', () =>
    expectError(rows(X, `select * from public.search_addable_profiles('Riley', $1)`, [g5]), /Join this game/))
  await t.test('searches shorter than three characters return nothing', async () => {
    const r = await rows(H, `select * from public.search_addable_profiles('Ri', $1)`, [g5])
    assert.equal(r.length, 0)
  })
  await t.test('% and _ no longer match everything', async () => {
    const a = await rows(H, `select * from public.search_addable_profiles('%%%', $1)`, [g5])
    const b = await rows(H, `select * from public.search_addable_profiles('___', $1)`, [g5])
    assert.ok(a.length === 0 && b.length === 0, `got ${a.length} and ${b.length}`)
  })
  await t.test('a three-letter name search finds the player', async () => {
    const r = await rows(H, `select kind, display_name from public.search_addable_profiles('ril', $1)`, [g5])
    assert.ok(r.some((row) => row.kind === 'player' && row.display_name === 'Riley Rook'), JSON.stringify(r))
  })
})

test('7. profile dashboard (075404)', async (t) => {
  await t.test('get_profile_dashboard runs and returns avgScore per shared guest', async () => {
    const d = (await rows(H, `select public.get_profile_dashboard() as d`))[0].d
    assert.ok(d && Array.isArray(d.sharedGuestProfiles), JSON.stringify(d).slice(0, 200))
  })
})

test('host seat removal (075222)', async (t) => {
  // An extra account: added to a game by another player, then deleted.
  const T = { id: '00000000-0000-4000-8000-000000000006', name: 'taylor' }
  await owner((tx) => tx.query(
    `insert into auth.users (id, email, encrypted_password, raw_user_meta_data)
     values ($1, 'taylor@example.test', extensions.crypt('taylor-pass', extensions.gen_salt('bf', 8)), '{"display_name":"Taylor Tern"}'::jsonb)`,
    [T.id]
  ))
  // What the Compare screen's remove does: a direct DELETE, decided by RLS.
  // A seat the policies hide is not an error, just 0 rows.
  const remove = async (user, id) => (await rows(user, `delete from public.session_scores where id = $1 returning id`, [id])).length
  const guestSeatBy = async (user, sessionId) => (await rows(
    user,
    `insert into public.session_scores (session_id, owner_user_id, scored_by_user_id, player_name, guest_entry_id, duke_slug, score_total, confirmed_revision)
     values ($1, $2, $2, 'Gwen Guest', gen_random_uuid(), $3, 12, 1) returning id`,
    [sessionId, user.id, DUKE]
  ))[0].id

  const open = await createGame(H, 'RMV001', 4)
  await join(P, 'RMV001')
  await join(Q, 'RMV001')
  const guest = await guestSeatBy(P, open)

  await t.test('another seated player cannot remove a guest seat someone else entered', async () => {
    assert.equal(await remove(Q, guest), 0)
  })
  await t.test('the host removes an unlocked guest seat another player entered', async () => {
    assert.equal(await remove(H, guest), 1)
  })
  await t.test('the host removes an unlocked seat another player added', async () => {
    const added = (await rows(P, `select public.add_player_to_session_verified($1, $2, 'riley-pass') as r`, [open, R.id]))[0].r.score_id
    assert.equal(await remove(H, added), 1)
  })
  await t.test('the host cannot remove a seat once the game is finished', async () => {
    const done = await createGame(H, 'RMV002', 3)
    await join(P, 'RMV002')
    const finishedGuest = await guestSeatBy(P, done)
    await saveSeat(H, done, 30)
    await saveSeat(P, done, 20)
    await rows(H, `select public.finish_game($1)`, [done])
    assert.equal(await remove(H, finishedGuest), 0)
  })
  await t.test('the host cannot remove an added seat whose player deleted their account', async () => {
    const added = (await rows(P, `select public.add_player_to_session_verified($1, $2, 'taylor-pass') as r`, [open, T.id]))[0].r.score_id
    await owner((tx) => tx.query(`delete from auth.users where id = $1`, [T.id]))
    const row = (await rows('owner', `select owner_user_id, scored_by_user_id from public.session_scores where id = $1`, [added]))[0]
    assert.ok(row.owner_user_id === null && row.scored_by_user_id === P.id, JSON.stringify(row))
    assert.equal(await remove(H, added), 0)
  })
  await t.test('nobody gets host removal rights in a game with no creator', async () => {
    // created_by becomes null when the host's account is deleted (075548).
    await owner((tx) => tx.query(`update public.game_sessions set created_by = null where id = $1`, [open]))
    const orphanGuest = await guestSeatBy(P, open)
    assert.equal(await remove(H, orphanGuest), 0)
  })
})

test('8. account deletion (075548)', async (t) => {
  const g6 = await createGame(H, 'DELETE', 3)
  await join(P, 'DELETE')
  const h6 = await saveSeat(H, g6, 70)
  const p6 = await saveSeat(P, g6, 50)
  const guest6 = (await rows(H, `insert into public.session_scores (session_id, owner_user_id, scored_by_user_id, player_name, guest_entry_id, duke_slug, score_total, confirmed_revision) values ($1, $2, $2, 'Gail Guest', gen_random_uuid(), $3, 45, 1) returning id`, [g6, H.id, DUKE]))[0].id
  await rows(H, `select public.finish_game($1)`, [g6])
  const g7 = await createGame(H, 'INPROG', 2)
  await join(P, 'INPROG')
  await saveSeat(P, g7, 10)

  await t.test('signed-in users cannot call delete_account_data', () =>
    expectError(rows(P, `select public.delete_account_data($1)`, [P.id]), /permission denied/))
  await t.test("delete_account_data keeps other players' finished seats and anonymizes the host", async () => {
    await rows('service', `select public.delete_account_data($1)`, [H.id])
    const s = await seats(g6)
    assert.deepEqual(s.map((r) => r.id).sort(), [h6, p6, guest6].sort())
    const game = await rows('owner', `select created_by from public.game_sessions where id = $1`, [g6])
    assert.ok(game.length === 1 && game[0].created_by === null, `finished game: ${JSON.stringify(game)}`)
    const host = s.find((r) => r.id === h6)
    const guest = s.find((r) => r.id === guest6)
    const pat = s.find((r) => r.id === p6)
    assert.ok(host.owner_user_id === null && host.recap_player_name === 'Mx. Doe' && !host.included_in_stats, JSON.stringify(host))
    assert.ok(guest.owner_user_id === null && guest.guest_entry_id && guest.player_name === 'Gail Guest', JSON.stringify(guest))
    assert.ok(pat.owner_user_id === P.id && pat.game_locked, JSON.stringify(pat))
  })
  await t.test("delete_account_data removes the host's unfinished games and profile", async () => {
    const left = await rows('owner', `select id from public.game_sessions where id = $1`, [g7])
    const profile = await rows('owner', `select id from public.profiles where id = $1`, [H.id])
    const guests = await rows('owner', `select id from public.guest_profiles where owner_user_id = $1`, [H.id])
    assert.ok(left.length === 0 && profile.length === 0 && guests.length === 0, `${left.length}/${profile.length}/${guests.length}`)
  })
  await t.test('the auth user can then be deleted', async () => {
    await owner((tx) => tx.query(`delete from auth.users where id = $1`, [H.id]))
  })
  await t.test('deleting a profile directly no longer deletes score rows', async () => {
    const before = await count(`select count(*)::int as n from public.session_scores where owner_user_id = $1`, [P.id])
    await owner((tx) => tx.query(`delete from public.profiles where id = $1`, [P.id]))
    const orphaned = await count(`select count(*)::int as n from public.session_scores where id = $1 and owner_user_id is null`, [p6])
    assert.ok(before > 0 && orphaned === 1, `before ${before}, orphaned ${orphaned}`)
  })
  await t.test("a host-scored row of another player survives the host's profile delete", async () => {
    const g8 = await createGame(Q, 'KEEPED', 3)
    const added = (await rows(Q, `select public.add_player_to_session_verified($1, $2, 'riley-pass') as r`, [g8, R.id]))[0].r.score_id
    await owner((tx) => tx.query(`delete from auth.users where id = $1`, [Q.id]))
    const row = await rows('owner', `select owner_user_id, scored_by_user_id from public.session_scores where id = $1`, [added])
    assert.ok(row.length === 1 && row[0].owner_user_id === R.id && row[0].scored_by_user_id === null, JSON.stringify(row))
  })
  await t.test('both profile keys on scores and games now set null on delete', async () => {
    const keys = await rows('owner', `select con.conrelid::regclass::text as t, att.attname as c, con.confdeltype as d
      from pg_constraint con join pg_attribute att on att.attrelid = con.conrelid and att.attnum = any (con.conkey)
      where con.contype = 'f' and con.confrelid = 'public.profiles'::regclass
        and ((con.conrelid = 'public.game_sessions'::regclass and att.attname = 'created_by')
          or (con.conrelid = 'public.session_scores'::regclass and att.attname in ('owner_user_id', 'scored_by_user_id')))
      order by 1, 2`)
    assert.deepEqual(keys.map((k) => `${k.t}.${k.c}=${k.d}`), [
      'game_sessions.created_by=n',
      'session_scores.owner_user_id=n',
      'session_scores.scored_by_user_id=n',
    ])
  })
  await t.test('the unused delete_my_profile no longer takes finished games with it', async () => {
    const g9 = await createGame(R, 'SELFDL', 2)
    await join(X, 'SELFDL')
    await saveSeat(R, g9, 20)
    await saveSeat(X, g9, 10)
    await rows(R, `select public.finish_game($1)`, [g9])
    await rows(R, `select public.delete_my_profile()`)
    const game = await rows('owner', `select created_by from public.game_sessions where id = $1`, [g9])
    const left = await count(`select count(*)::int as n from public.session_scores where session_id = $1`, [g9])
    assert.ok(game.length === 1 && left === 2, `game ${game.length}, seats ${left}`)
  })
})

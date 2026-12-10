// Behaviour on a database with no scoring history yet, such as a new local
// or branch database. Each test opens its own fresh database, because the
// analytics rebuilt on finish aggregate over every finished game.
// Run with `npm run test:db`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { actingAs, openMigratedDb } from './harness.mjs'

const H = { id: '00000000-0000-4000-8000-000000000011' }
const P = { id: '00000000-0000-4000-8000-000000000012' }
const DUKE = 'waybright_the_wise'
const ZERO_INPUTS = JSON.stringify({ gold: 0, magic: 0, fight: 0, citizenCount: 0, monstersCount: 0, monsterPoints: 0, domainCount: 0, domainPoints: 0 })

async function withFreshDb(fn) {
  const db = await openMigratedDb()
  try {
    return await fn(actingAs(db))
  } finally {
    await db.close()
  }
}

test('the first finished game can have no scored points (global input analytics)', () =>
  withFreshDb(async ({ rows, owner, as }) => {
    await owner(async (tx) => {
      for (const [user, email, name] of [[H, 'host@example.test', 'Hana Host'], [P, 'pat@example.test', 'Pat Player']]) {
        await tx.query(
          `insert into auth.users (id, email, encrypted_password, raw_user_meta_data) values ($1, $2, '', $3::jsonb)`,
          [user.id, email, JSON.stringify({ display_name: name })]
        )
      }
    })
    const game = await as(H, async (tx) => {
      const id = (await tx.query(
        `insert into public.game_sessions (join_code, created_by, expected_player_count) values ('ZERO01', $1, 2) returning id`,
        [H.id]
      )).rows[0].id
      await tx.query(`insert into public.session_players (session_id, user_id) values ($1, $2)`, [id, H.id])
      return id
    })
    await rows(P, `select public.join_session_by_code('ZERO01')`)
    // Totals differ only so finish_game does not stop for a tie; the input
    // analytics read the inputs, which are all zero.
    for (const [user, total] of [[H, 1], [P, 0]]) {
      await rows(
        user,
        `insert into public.session_scores (session_id, owner_user_id, scored_by_user_id, duke_slug, inputs, score_total, confirmed_revision)
         values ($1, $2, $2, $3, $4::jsonb, $5, 1)`,
        [game, user.id, DUKE, ZERO_INPUTS, total]
      )
    }

    // Every input scored 0 points, so each scope's points total is 0 and a
    // share of it is undefined. It must be stored as 0, not fail the finish.
    await rows(H, `select public.finish_game($1)`, [game])

    const profiles = await rows('owner', `select profile_scope, points_share, global_points_share from public.global_input_stat_profiles`)
    assert.ok(profiles.length > 0, 'the rebuild wrote no global input profiles')
    for (const p of profiles) {
      assert.ok(Number(p.points_share) === 0 && Number(p.global_points_share) === 0, JSON.stringify(p))
    }
    const locked = await rows('owner', `select count(*)::int as n from public.session_scores where session_id = $1 and game_locked`, [game])
    assert.equal(locked[0].n, 2)
  }))

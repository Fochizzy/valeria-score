import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { cards } from '../../data/cards.ts'
import { computeGameCategoryBreakdown } from '../../lib/score-category-breakdown.ts'
import { calculateTotalScore, createEmptyInputs } from '../../lib/scoring.ts'
import { replayScoreMigrations } from './replay-score-migrations.js'

const SLUG = 'tsoukalos_the_conspirator'
const HOST_ID = '00000000-0000-4000-8000-000000000031'
const RESOURCES = [[0, 0, 0], [5, 1, 1], [2, 2, 2], [3, 4, 0], [7, 3, 8], [1, 0, 1]]
const card = (slug) => cards.find((item) => item.slug === slug)
let db

before(async () => {
  db = await PGlite.create({ extensions: { pgcrypto } })
  await replayScoreMigrations((sql) => db.exec(sql), (sql) => db.transaction((tx) => tx.exec(sql)))
  await db.query('insert into auth.users (id) values ($1)', [HOST_ID])
})

after(() => db?.close())

test('the database stores the same Tsoukalos rules as the app', async () => {
  const { rows } = await db.query(
    'select stat_key, multiplier, scoring_mode from private.duke_score_rules where duke_slug = $1', [SLUG])
  assert.deepEqual(
    Object.fromEntries(rows.map((row) => [row.stat_key, `${row.multiplier}:${row.scoring_mode}`])),
    {
      gold: '1:division',
      magic: '2:division',
      fight: '2:division',
      domainCount: '2:multiply',
      vp: '1:multiply',
      monsterPoints: '1:multiply',
      domainPoints: '1:multiply',
    },
  )
})

test('finished games get the same category points in the database as in the app, for every duke', async () => {
  const expected = new Map()
  let game = 0

  for (const [gold, magic, fight] of RESOURCES) {
    for (const { slug } of cards) {
      game += 1
      const inputs = { ...createEmptyInputs(), gold, magic, fight, domainCount: 3, monstersCount: 2, holy: 1, vp: 4, domainPoints: 5 }
      const { rows: [session] } = await db.query(
        `insert into public.game_sessions (created_by, join_code, expected_player_count)
         values ($1, $2, 2) returning id`, [HOST_ID, `T${game}`])
      const { rows: [seat] } = await db.query(
        `insert into public.session_scores
           (session_id, owner_user_id, scored_by_user_id, duke_slug, inputs, score_total, confirmed_revision, game_locked, included_in_stats)
         values ($1, $2, $2, $3, $4, $5, 1, true, true) returning id`,
        [session.id, HOST_ID, slug, inputs, calculateTotalScore(card(slug), inputs)])
      expected.set(seat.id, { slug, inputs })
    }
  }

  const { rows } = await db.query('select * from private.session_score_categories')
  assert.equal(rows.length, expected.size)
  for (const row of rows) {
    const { slug, inputs } = expected.get(row.id)
    const points = computeGameCategoryBreakdown(card(slug), inputs)
    const label = `${slug} ${JSON.stringify(inputs)}`
    assert.equal(Number(row.resources_pts), points.resources, label)
    assert.equal(Number(row.total_pts), points.total, label)
    assert.equal(Number(row.score), points.total, label)
  }

  const { rows: [trend] } = await db.query(
    'select games, score_sum::int as score_sum, total_pts::int as total_pts from public.duke_trend_stats where duke_slug = $1', [SLUG])
  assert.equal(trend.games, RESOURCES.length)
  assert.equal(trend.total_pts, trend.score_sum)
})

test('players still cannot read the category view', async () => {
  for (const role of ['anon', 'authenticated']) {
    const { rows } = await db.query(
      `select has_table_privilege($1, 'private.session_score_categories', 'select') as allowed`, [role])
    assert.equal(rows[0].allowed, false, role)
  }
})

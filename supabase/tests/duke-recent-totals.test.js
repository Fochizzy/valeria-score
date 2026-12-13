import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { replayScoreMigrations } from './replay-score-migrations.js'

// The Meta Snapshot sums duke_recent_stats in the database. A busy week holds
// more duke-hours than PostgREST's default max-rows (1000), so reading the
// hourly rows from the app would come back cut short.
const USER_ID = '00000000-0000-4000-8000-000000000021'
const NOW = Date.parse('2026-12-12T12:00:00Z')
const HOUR_MS = 60 * 60 * 1000
const SINCE = new Date(NOW - 7 * 24 * HOUR_MS).toISOString()
const DUKES = Array.from({ length: 25 }, (_, index) => `duke_${String(index).padStart(2, '0')}`)
let db

before(async () => {
  db = await PGlite.create({ extensions: { pgcrypto } })
  await replayScoreMigrations((sql) => db.exec(sql), (sql) => db.transaction((tx) => tx.exec(sql)))
  await db.query('insert into auth.users (id) values ($1)', [USER_ID])

  // 25 dukes x 48 hours inside the window = 1200 rows, plus one hour per duke
  // just before it that must not count.
  await db.query(
    `insert into public.duke_recent_stats (duke_slug, hour, games, score_sum)
     select duke, $2::timestamptz + make_interval(hours => h), 1, 50
     from unnest($1::text[]) as duke, generate_series(0, 47) as h
     union all
     select duke, $2::timestamptz - interval '1 hour', 100, 99999
     from unnest($1::text[]) as duke`,
    [DUKES, SINCE],
  )
})

after(() => db?.close())

function callAs(role, sql, params) {
  return db.transaction(async (tx) => {
    if (role === 'authenticated') {
      await tx.query(
        `select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)`,
        [JSON.stringify({ sub: USER_ID, role }), USER_ID],
      )
    }
    await tx.exec(`set local role ${role}`)
    return (await tx.query(sql, params)).rows
  })
}

test('the totals cover every duke-hour in the window, one row per duke', async () => {
  const [{ count }] = (await db.query('select count(*)::int as count from public.duke_recent_stats')).rows
  assert.ok(count > 1000, `${count} rows is past the default row cap`)

  const rows = await callAs('authenticated',
    'select duke_slug, games::int as games, score_sum::int as score_sum from public.duke_recent_totals($1)',
    [SINCE])
  assert.equal(rows.length, DUKES.length)
  assert.deepEqual(rows.map((row) => row.duke_slug), DUKES)
  for (const row of rows) {
    assert.deepEqual([row.games, row.score_sum], [48, 48 * 50], row.duke_slug)
  }
})

test('anon cannot call the totals', async () => {
  await assert.rejects(
    () => callAs('anon', 'select * from public.duke_recent_totals($1)', [SINCE]),
    { code: '42501' },
  )
})

import assert from 'node:assert/strict'
import { after, before, beforeEach, test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { replayScoreMigrations } from './replay-score-migrations.js'

const A = '00000000-0000-4000-8000-0000000000a1'
const B = '00000000-0000-4000-8000-0000000000b1'
const TABLE_1 = '00000000-0000-4000-8000-0000000000c1'
const TABLE_2 = '00000000-0000-4000-8000-0000000000c2'
let db

before(async () => {
  db = await PGlite.create({ extensions: { pgcrypto } })
  await replayScoreMigrations((sql) => db.exec(sql), (sql) => db.transaction((tx) => tx.exec(sql)))
  await db.query('insert into auth.users (id) values ($1), ($2)', [A, B])
  await db.query(
    `insert into public.game_sessions (id, join_code, created_by)
     values ($1, 'AAAAAA', $3), ($2, 'BBBBBB', $3)`,
    [TABLE_1, TABLE_2, A]
  )
})
after(() => db?.close())
beforeEach(() => db.exec('delete from public.tableau_scan_usage'))

const as = (role, sql, params) =>
  db.transaction(async (tx) => {
    await tx.exec(`set local role ${role}`)
    return (await tx.query(sql, params)).rows
  })

async function claim(user, table, photos, limits = [10, 20, 30], role = 'service_role') {
  const [row] = await as(role, 'select public.claim_tableau_scan($1, $2, $3, $4, $5, $6) as claim', [
    user,
    table,
    photos,
    ...limits,
  ])
  return row.claim
}

test('claims add up to each limit and stop there', async () => {
  assert.deepEqual(await claim(A, TABLE_1, 4), { allowed: true, reason: null, retry_after_seconds: null })
  assert.equal((await claim(A, TABLE_1, 6)).allowed, true)
  const refused = await claim(A, TABLE_2, 1)
  assert.equal(refused.reason, 'user')
  assert.ok(refused.retry_after_seconds > 86000 && refused.retry_after_seconds <= 86400)
  assert.equal((await claim(B, TABLE_1, 4, [99, 13, 99])).reason, 'session')
  assert.equal((await claim(B, TABLE_2, 4, [99, 99, 13])).reason, 'app')
  assert.equal((await claim(B, TABLE_2, 1, [0, 0, 0])).allowed, false)
  // Refused claims are not recorded.
  const { rows } = await db.query('select sum(photos)::int as total from public.tableau_scan_usage')
  assert.equal(rows[0].total, 10)
})

test('scans older than a day no longer count', async () => {
  await claim(A, TABLE_1, 10)
  await db.exec(`update public.tableau_scan_usage set created_at = now() - interval '25 hours'`)
  assert.equal((await claim(A, TABLE_1, 10)).allowed, true)
  await db.exec(`update public.tableau_scan_usage set created_at = now() - interval '8 days'`)
  await claim(A, TABLE_1, 1)
  const { rows } = await db.query('select count(*)::int as count from public.tableau_scan_usage')
  assert.equal(rows[0].count, 1)
})

test('deleting an account does not hand back the app-wide allowance', async () => {
  const gone = '00000000-0000-4000-8000-0000000000d1'
  await db.query('insert into auth.users (id) values ($1)', [gone])
  await claim(gone, TABLE_1, 5)
  await db.query('delete from auth.users where id = $1', [gone])
  assert.equal((await claim(B, TABLE_2, 1, [9, 9, 5])).reason, 'app')
})

test('clients can neither claim nor look', async () => {
  for (const role of ['anon', 'authenticated']) {
    await assert.rejects(claim(A, TABLE_1, 1, undefined, role), { code: '42501' })
    await assert.rejects(as(role, 'select * from public.tableau_scan_usage'), { code: '42501' })
    await assert.rejects(as(role, 'delete from public.tableau_scan_usage'), { code: '42501' })
  }
})

test('nonsense is refused', async () => {
  await assert.rejects(claim(A, TABLE_1, 0), { code: '22023' })
  await assert.rejects(claim(null, TABLE_1, 1), { code: '22023' })
  await assert.rejects(claim(A, TABLE_1, 1, [null, 1, 1]), { code: '22023' })
})

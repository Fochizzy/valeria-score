// Shared setup for the PGlite database tests: open an in-process Postgres,
// load the stand-in base schema, replay supabase/migrations in filename
// order, and run queries as the Supabase API roles.
//
// Nothing here connects to a Supabase project or any network database.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'

const here = path.dirname(fileURLToPath(import.meta.url))

export const MIGRATIONS_DIR = path.resolve(here, '..', 'migrations')
export const STAND_IN_SCHEMA = path.join(here, 'stand-in-base-schema.sql')

// Migrations expected to fail on replay, with the error each must still
// raise. Anything else that fails is a test failure, and so is a listed
// migration that starts applying (the list would then be stale).
export const KNOWN_FAILURES = [
  {
    file: '20260422_make_duke_stats_global_from_session_scores.sql',
    // Its 8-digit version sorts after 20260422130500, which already created
    // duke_global_stats as a table, so its `create or replace view` stops
    // there and the whole file rolls back.
    error: /"duke_global_stats" is not a view/,
    reason: 'replaces analytics tables that an earlier migration created with views',
  },
]

export function listMigrations(dir = MIGRATIONS_DIR) {
  return fs.readdirSync(dir).filter((name) => name.endsWith('.sql')).sort()
}

export function readMigration(name, dir = MIGRATIONS_DIR) {
  return fs.readFileSync(path.join(dir, name), 'utf8')
}

// Some migrations wrap themselves in begin/commit. Each one is replayed in a
// transaction of its own, so strip those lines to keep the outer one intact.
function withoutOwnTransaction(sql) {
  return sql.replace(/^\s*(begin|commit)\s*;\s*$/gim, '')
}

export async function openDb() {
  return PGlite.create({ extensions: { pgcrypto } })
}

// Runs one migration file in its own transaction; rolls back and rethrows
// on error so a failed file leaves nothing behind.
export async function applyMigration(db, name, dir = MIGRATIONS_DIR) {
  const sql = withoutOwnTransaction(readMigration(name, dir))
  try {
    await db.exec('begin;\n' + sql + '\ncommit;')
  } catch (error) {
    await db.exec('rollback;').catch(() => {})
    throw error
  }
}

// Loads the stand-in schema, then every migration.
// Returns [{ name, message }] for each file that failed; replay continues
// past failures so one bad file does not hide later ones.
export async function replayMigrations(db, { dir = MIGRATIONS_DIR } = {}) {
  await db.exec(fs.readFileSync(STAND_IN_SCHEMA, 'utf8'))
  const failures = []
  for (const name of listMigrations(dir)) {
    try {
      await applyMigration(db, name, dir)
    } catch (error) {
      failures.push({ name, message: error.message })
    }
  }
  return failures
}

// Splits replay failures into the expected ones and everything else.
export function classifyFailures(failures) {
  const unexpected = []
  const known = []
  for (const failure of failures) {
    const entry = KNOWN_FAILURES.find((k) => k.file === failure.name)
    if (entry && entry.error.test(failure.message)) known.push(failure)
    else unexpected.push(failure)
  }
  const missingKnown = KNOWN_FAILURES.filter((k) => !failures.some((f) => f.name === k.file))
  return { known, unexpected, missingKnown }
}

export function describeFailures(failures) {
  return failures.map((f) => `${f.name}: ${f.message}`).join('\n')
}

// A fresh database with the full history replayed. Throws if any migration
// other than a known failure did not apply, so scenario tests never run on
// a half-built schema.
export async function openMigratedDb(options) {
  const db = await openDb()
  const { unexpected } = classifyFailures(await replayMigrations(db, options))
  if (unexpected.length) {
    await db.close()
    throw new Error('migrations failed to apply:\n' + describeFailures(unexpected))
  }
  return db
}

// Runs fn(tx) in a transaction as one of:
//   'owner'   - the database owner (bypasses RLS, like the SQL editor)
//   'service' - service_role, as the edge functions use it
//   { id }    - a signed-in user: role authenticated, auth.uid() = id
export function actingAs(db) {
  async function as(user, fn) {
    return db.transaction(async (tx) => {
      if (user === 'service') {
        await tx.query(`select set_config('request.jwt.claims', '{"role":"service_role"}', true)`)
        await tx.exec('set local role service_role')
      } else if (user !== 'owner') {
        await tx.query(
          `select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)`,
          [JSON.stringify({ sub: user.id, role: 'authenticated' }), user.id]
        )
        await tx.exec('set local role authenticated')
      }
      return fn(tx)
    })
  }
  async function rows(user, sql, params = []) {
    return as(user, async (tx) => (await tx.query(sql, params)).rows)
  }
  return { as, rows, owner: (fn) => as('owner', fn) }
}

// Awaits a promise that must reject with an error whose SQLSTATE or message
// matches pattern. Returns the error text for comparisons.
export async function expectError(promise, pattern) {
  try {
    await promise
  } catch (error) {
    const text = `${error.code ?? ''} ${error.message}`.trim()
    if (!pattern.test(text)) throw new Error(`expected an error matching ${pattern}, got: ${text}`)
    return text
  }
  throw new Error(`expected an error matching ${pattern}, but it succeeded`)
}

import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'

const LEGACY_VIEW_MIGRATION = '20260422_make_duke_stats_global_from_session_scores.sql'
const migrations = new URL('../migrations/', import.meta.url)

// Production already has every migration up to this one except the two named
// below, which were held back for the app update. They sort before it by
// filename but run after it (docs/database-hardening-2026-12.md).
export const LAST_IN_PRODUCTION = '_rollup_tables_read_only.sql'
const HELD_BACK = ['_scope_session_rls_to_members.sql', '_require_guest_claim_code.sql']

/** Migration filenames in the order production runs them. */
export async function productionOrder() {
  const names = (await readdir(migrations)).filter((name) => name.endsWith('.sql')).sort()
  const heldBack = names.filter((name) => HELD_BACK.some((suffix) => name.endsWith(suffix)))
  assert.equal(heldBack.length, HELD_BACK.length)

  const rest = names.filter((name) => !heldBack.includes(name))
  const boundary = rest.findIndex((name) => name.endsWith(LAST_IN_PRODUCTION)) + 1
  assert.ok(boundary > 0)
  return [...rest.slice(0, boundary), ...heldBack, ...rest.slice(boundary)]
}

export async function applyMigration(name, inTransaction) {
  const migration = await readFile(new URL(name, migrations), 'utf8')
  const body = migration.replace(/^\s*(begin|commit)\s*;\s*$/gim, '')
  const apply = () => inTransaction(body)

  if (name === LEGACY_VIEW_MIGRATION) {
    // This dated migration tries to replace an analytics table with a view.
    await assert.rejects(apply, /"duke_global_stats" is not a view/)
  } else {
    await apply().catch((error) => {
      throw new Error(`Could not apply ${name}: ${error.message}`, { cause: error })
    })
  }
}

/**
 * Rebuilds the database. `through` stops after the migration whose filename
 * ends with it.
 */
export async function replayScoreMigrations(execute, inTransaction, { through } = {}) {
  await execute(await readFile(new URL('./stand-in-base-schema.sql', import.meta.url), 'utf8'))

  for (const name of await productionOrder()) {
    await applyMigration(name, inTransaction)
    if (through && name.endsWith(through)) return
  }
  assert.ok(!through, `No migration ends with ${through}`)
}

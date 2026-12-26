import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'

const LEGACY_VIEW_MIGRATION = '20260422_make_duke_stats_global_from_session_scores.sql'
const migrations = new URL('../migrations/', import.meta.url)

// Where production stood before the anonymous-player migrations of 2026-12-26
// (docs/database-hardening-2026-12.md).
export const LAST_BEFORE_ANONYMOUS_PLAYERS = '_rollup_tables_read_only.sql'

/** Migration filenames in the order production ran them. */
export async function productionOrder() {
  return (await readdir(migrations)).filter((name) => name.endsWith('.sql')).sort()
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

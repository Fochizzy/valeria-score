import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'

const LEGACY_VIEW_MIGRATION = '20260422_make_duke_stats_global_from_session_scores.sql'
const migrations = new URL('../migrations/', import.meta.url)

export async function replayScoreMigrations(execute, inTransaction) {
  await execute(await readFile(new URL('./stand-in-base-schema.sql', import.meta.url), 'utf8'))

  const history = (await readdir(migrations)).filter((name) => name.endsWith('.sql')).sort()
  for (const name of history) {
    const migration = await readFile(new URL(name, migrations), 'utf8')
    const body = migration.replace(/^\s*(begin|commit)\s*;\s*$/gim, '')
    const apply = () => inTransaction(body)

    if (name === LEGACY_VIEW_MIGRATION) {
      // This dated migration tries to replace an analytics table with a view.
      await assert.rejects(apply, /"duke_global_stats" is not a view/)
    } else {
      await apply().catch((error) => {
        throw new Error(`Could not apply ${name}`, { cause: error })
      })
    }
  }
}

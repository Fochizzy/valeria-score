import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'

const migrationsDir = path.join(process.cwd(), 'supabase', 'migrations')
const tables = [
  'player_global_stats',
  'player_global_stats_30d',
  'player_duke_stats',
  'player_duke_stats_30d',
  'duke_global_stats',
  'duke_input_stat_profiles',
  'global_input_stat_profiles',
  'global_game_margin_stats',
]

test('older analytics rollups restore only authenticated and service-role SELECT grants', () => {
  const migrations = fs.readdirSync(migrationsDir).filter((name) => /^\d+_rollup_tables_read_only\.sql$/.test(name))
  assert.equal(migrations.length, 1)
  const sql = fs.readFileSync(path.join(migrationsDir, migrations[0]), 'utf8').replace(/--.*$/gm, '')

  for (const table of tables) {
    const revoke = new RegExp(`revoke all on public\\.${table} from public, anon, authenticated;`, 'i')
    const grant = new RegExp(`grant select on public\\.${table} to authenticated, service_role;`, 'i')
    assert.match(sql, revoke, table)
    assert.match(sql, grant, table)
    assert.ok(sql.search(revoke) < sql.search(grant), `revoke precedes grant for ${table}`)
  }

  assert.equal([...sql.matchAll(/\bgrant\b/gi)].length, tables.length)
})

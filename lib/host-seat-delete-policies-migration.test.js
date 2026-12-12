// SQL tests for supabase/migrations/*_restore_host_seat_delete_policies.sql,
// which recreates the two host delete policies on session_scores that
// production lacked (first written in 20260422235500 and 20260429091500).
//
// Same habits as the other migration tests: SQL is read as text with
// comments stripped, patterns join tokens with \s+ so a clause cannot be
// paired with a different statement, and each block checks that this file is
// still the latest one defining the policy.

const test = require('node:test')
const assert = require('node:assert/strict')
const {
  latestMigrationMatching,
  listMigrationNames,
  readMigration,
} = require('./migration-sql-helpers.js')

const migration = readMigration(/^\d+_restore_host_seat_delete_policies\.sql$/)

const HOST_OF_THIS_GAME =
  'exists \\(\\s*select 1\\s+from public\\.game_sessions gs\\s+' +
  'where gs\\.id = session_scores\\.session_id\\s+' +
  'and gs\\.created_by = \\(select auth\\.uid\\(\\)\\)\\s*\\)'

test('both host delete policies are dropped before they are created again', () => {
  for (const policy of [
    'session_scores_delete_session_creator_guest_scores',
    'session_scores_delete_session_creator_added_player_scores',
  ]) {
    const drop = migration.sql.indexOf(
      `drop policy if exists ${policy} on public.session_scores;`
    )
    const create = migration.sql.indexOf(`create policy ${policy}\n`)
    assert.ok(drop >= 0, `expected ${policy} to be dropped if it exists`)
    assert.ok(create > drop, `expected ${policy} to be created after the drop`)
  }
})

test('the host may delete an unlocked guest-entry row in their own game', () => {
  assert.match(
    migration.sql,
    new RegExp(
      'create policy session_scores_delete_session_creator_guest_scores\\s+' +
        'on public\\.session_scores\\s+for delete\\s+to authenticated\\s+' +
        'using \\(\\s*guest_entry_id is not null\\s+' +
        'and not coalesce\\(game_locked, false\\)\\s+' +
        `and ${HOST_OF_THIS_GAME}\\s*\\);`
    )
  )
})

test('the host may delete an unlocked added-player row that someone else entered', () => {
  assert.match(
    migration.sql,
    new RegExp(
      'create policy session_scores_delete_session_creator_added_player_scores\\s+' +
        'on public\\.session_scores\\s+for delete\\s+to authenticated\\s+' +
        'using \\(\\s*guest_entry_id is null\\s+' +
        'and guest_profile_id is null\\s+' +
        'and player_name is not null\\s+' +
        'and owner_user_id is not null\\s+' +
        'and scored_by_user_id is distinct from owner_user_id\\s+' +
        'and not coalesce\\(game_locked, false\\)\\s+' +
        `and ${HOST_OF_THIS_GAME}\\s*\\);`
    )
  )
})

test('a game with no creator gives nobody host delete rights', () => {
  assert.doesNotMatch(migration.sql, /created_by is null/)
  assert.doesNotMatch(migration.sql, /coalesce\(\s*gs\.created_by/)
  assert.doesNotMatch(migration.sql, /created_by is not distinct from/)
})

test('auth.uid() is always wrapped in a select', () => {
  assert.doesNotMatch(migration.sql, /(?<!select )auth\.uid\(\)/)
})

test('only the two host delete policies change; the editor policy is left alone', () => {
  const created = [...migration.sql.matchAll(/create policy (\w+)/g)].map((m) => m[1])
  assert.deepEqual(created.sort(), [
    'session_scores_delete_session_creator_added_player_scores',
    'session_scores_delete_session_creator_guest_scores',
  ])
  assert.doesNotMatch(migration.sql, /session_scores_delete_scored_by/)
  assert.doesNotMatch(migration.sql, /for (all|insert|update|select)\b/)
})

test('no later migration redefines the host delete policies', () => {
  assert.equal(
    latestMigrationMatching(/create policy session_scores_delete_session_creator_guest_scores\b/),
    migration.name
  )
  assert.equal(
    latestMigrationMatching(/create policy session_scores_delete_session_creator_added_player_scores\b/),
    migration.name
  )
})

// Policies are combined with OR, so a later delete policy on session_scores
// could give back what these two hold back. Later ones may change other
// delete policies (20261210094716 limits the editor policy to unfinished
// games), but none may let a finished row be deleted.
test('every later delete policy on session_scores leaves finished rows alone', () => {
  const statements = []
  for (const name of listMigrationNames().filter((candidate) => candidate > migration.name)) {
    const { sql } = readMigration(new RegExp(`^${name.replace(/\./g, '\\.')}$`))
    const policies = sql.matchAll(/create policy (\w+)\s+on public\.session_scores\s+for (?:delete|all)\b[^;]*;/g)
    for (const [statement, policy] of policies) statements.push({ name, policy, statement })
  }
  for (const { name, policy, statement } of statements) {
    assert.match(statement, /\bnot coalesce\(game_locked, false\)/, `${name}: ${policy}`)
  }
})

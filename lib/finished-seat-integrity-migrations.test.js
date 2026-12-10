// SQL tests for the third batch of 2026-12-10 migrations
// (supabase/migrations/20261210094612 .. 20261210094802): finished seats keep
// their place when a guest or account goes, Profile counts the whole table,
// and a seat's owner can read the rest of the table.
//
// The behaviour is exercised against a replayed database outside the repo;
// these checks pin the statements that behaviour depends on.

const test = require('node:test')
const assert = require('node:assert/strict')
const {
  functionStatement,
  latestMigrationMatching,
  listMigrationNames,
  readMigration,
  stripSqlComments,
} = require('./migration-sql-helpers.js')

const detachedMigration = readMigration(/^\d+_detached_guest_seats_have_no_owner\.sql$/)
const guestDeleteMigration = readMigration(/^\d+_keep_finished_seats_when_a_guest_is_deleted\.sql$/)
const seatReadMigration = readMigration(/^\d+_seat_owners_read_their_games\.sql$/)

// ---------- 20261210094612: detached guest seats ----------

test('finished seats detached before the change lose their owner and drop out of stats', () => {
  assert.match(
    detachedMigration.sql,
    /update public\.session_scores ss\s+set\s+owner_user_id = null,\s+scored_by_user_id = null,\s+included_in_stats = false,\s+updated_at = now\(\)\s+where ss\.guest_profile_id is null\s+and ss\.guest_entry_id is not null\s+and coalesce\(ss\.game_locked, false\)/
  )
})

// ---------- 20261210094716: deleting a guest ----------

test('the scored-by delete policy only covers unfinished games', () => {
  assert.match(
    guestDeleteMigration.sql,
    /create policy session_scores_delete_scored_by\s+on public\.session_scores\s+for delete\s+to authenticated\s+using \(\s+scored_by_user_id = \(select auth\.uid\(\)\)\s+and not coalesce\(game_locked, false\)\s+\);/
  )
  assert.equal(
    latestMigrationMatching(/create policy session_scores_delete_scored_by\b/),
    guestDeleteMigration.name
  )
})

test('a guest delete detaches its finished seats and removes its unfinished ones first', () => {
  const fn = functionStatement(
    guestDeleteMigration.sql,
    /create or replace function public\.guest_profiles_detach_seats\(\)/
  )
  assert.match(fn, /returns trigger\s+language plpgsql\s+security definer\s+set search_path = ''/)
  assert.match(
    fn,
    /set\s+guest_profile_id = null,\s+owner_user_id = null,\s+scored_by_user_id = null,\s+included_in_stats = false,/
  )
  assert.match(fn, /where ss\.guest_profile_id = old\.id\s+and coalesce\(ss\.game_locked, false\);/)
  assert.match(
    fn,
    /delete from public\.session_scores ss\s+where ss\.guest_profile_id = old\.id\s+and not coalesce\(ss\.game_locked, false\);\s+return old;/
  )
  assert.match(
    guestDeleteMigration.sql,
    /create trigger guest_profiles_detach_seats\s+before delete on public\.guest_profiles\s+for each row\s+execute function public\.guest_profiles_detach_seats\(\);/
  )
  assert.match(
    guestDeleteMigration.sql,
    /revoke all on function public\.guest_profiles_detach_seats\(\) from public, anon, authenticated;/
  )
})

test('finished seats of guests deleted before the change are detached too', () => {
  assert.match(
    guestDeleteMigration.sql,
    /update public\.session_scores ss\s+set\s+guest_profile_id = null,\s+owner_user_id = null,\s+scored_by_user_id = null,\s+included_in_stats = false,[\s\S]*?where ss\.guest_profile_id is not null\s+and coalesce\(ss\.game_locked, false\)\s+and not exists \(\s+select 1\s+from public\.guest_profiles gp\s+where gp\.id = ss\.guest_profile_id\s+\);/
  )
})

// ---------- 20261210094802: reading the table ----------

test('a seat owner reads every seat of their game through can_access_game_session', () => {
  assert.match(
    seatReadMigration.sql,
    /create policy session_scores_select_session_members\s+on public\.session_scores\s+for select\s+to authenticated\s+using \(\s+owner_user_id = \(select auth\.uid\(\)\)\s+or public\.can_access_game_session\(session_id\)\s+\);/
  )
  assert.equal(
    latestMigrationMatching(/create policy session_scores_select_session_members\b/),
    seatReadMigration.name
  )
})

// ---------- coordination ----------

// Another branch redefines these three in a migration whose version sorts
// after this batch (20261210140000_analytics_use_stored_placement). A change
// here would be overwritten without notice when that one applies.
test('this batch leaves the analytics rebuild functions alone', () => {
  const batchNames = [
    'detached_guest_seats_have_no_owner',
    'profile_dashboard_counts_every_seat',
    'keep_finished_seats_when_a_guest_is_deleted',
    'seat_owners_read_their_games',
  ]
  const batch = listMigrationNames().filter((name) => batchNames.some((suffix) => name.endsWith(`_${suffix}.sql`)))
  assert.equal(batch.length, batchNames.length, 'expected the four batch files')
  for (const name of batch) {
    const { sql } = readMigration(new RegExp(`^${name.replace(/\./g, '\\.')}$`))
    assert.doesNotMatch(
      stripSqlComments(sql),
      /function\s+private\.(rebuild_public_analytics_base|refresh_duke_input_analytics|refresh_global_input_analytics)\s*\(/,
      name
    )
  }
})

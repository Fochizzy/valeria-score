// SQL tests for the 2026-12-10 database hardening migrations
// (supabase/migrations/20261210120000 .. 20261210120500).
//
// Like the other migration tests these read SQL as text. Two habits keep them
// meaningful:
//   * Patterns join tokens with \s+ rather than [\s\S]*, so an assertion
//     cannot pair a clause from one statement with another statement further
//     down the file.
//   * Each block also checks that the migration it reads is still the LATEST
//     one defining that function or policy set. A later migration that
//     redefines it (and drops a guard) then fails here instead of leaving
//     these tests green against a superseded file.

const fs = require('fs')
const path = require('path')
const process = require('node:process')
const test = require('node:test')
const assert = require('node:assert/strict')

const migrationsDir = path.join(process.cwd(), 'supabase', 'migrations')

function listMigrationNames() {
  return fs
    .readdirSync(migrationsDir)
    .filter((name) => name.endsWith('.sql'))
    .sort()
}

function readMigration(basenamePattern) {
  const matches = listMigrationNames().filter((name) => basenamePattern.test(name))
  assert.equal(
    matches.length,
    1,
    `Expected exactly one migration matching ${basenamePattern}, found ${matches.length}: ${matches.join(', ')}`
  )
  return {
    name: matches[0],
    sql: stripSqlComments(fs.readFileSync(path.join(migrationsDir, matches[0]), 'utf8')),
  }
}

// Assertions look at executable SQL only: the header comments quote the old
// `using (true)` policies they replace. None of these files has `--` inside a
// string literal.
function stripSqlComments(sql) {
  return sql.replace(/\r\n/g, '\n').replace(/--[^\n]*/g, '')
}

function latestMigrationMatching(pattern) {
  let latest = null
  for (const name of listMigrationNames()) {
    const sql = fs.readFileSync(path.join(migrationsDir, name), 'utf8')
    if (pattern.test(sql)) latest = name
  }
  return latest
}

// The text of one `create ... function` statement, up to its closing `$$;`.
function functionStatement(sql, headerPattern) {
  const match = headerPattern.exec(sql)
  assert.ok(match, `Expected a function header matching ${headerPattern}`)
  const end = sql.indexOf('\n$$;', match.index)
  assert.ok(end > match.index, `Expected ${headerPattern} to end with $$;`)
  return sql.slice(match.index, end + 4)
}

const helperMigration = readMigration(/^\d+_add_session_access_helper_and_join_rpc\.sql$/)
const rlsMigration = readMigration(/^\d+_scope_session_rls_to_members\.sql$/)
const scoreGuardMigration = readMigration(/^\d+_guard_session_score_writes\.sql$/)
const claimMigration = readMigration(/^\d+_require_guest_claim_code\.sql$/)
const addPlayerMigration = readMigration(/^\d+_add_player_checks_membership_first\.sql$/)
const dashboardMigration = readMigration(/^\d+_profile_dashboard_guest_avg_score\.sql$/)

// ---------- 20261210120000: access helper + join RPC ----------

test('can_access_game_session covers creator, seated players and score-row owners or editors', () => {
  const fn = functionStatement(
    helperMigration.sql,
    /create or replace function public\.can_access_game_session\(p_session_id uuid\)/
  )

  assert.match(fn, /language sql\s+stable\s+security definer\s+set search_path = ''/)
  assert.match(
    fn,
    /from public\.game_sessions gs\s+where gs\.id = p_session_id\s+and gs\.created_by = \(select auth\.uid\(\)\)/
  )
  assert.match(
    fn,
    /from public\.session_players sp\s+where sp\.session_id = p_session_id\s+and sp\.user_id = \(select auth\.uid\(\)\)/
  )
  assert.match(
    fn,
    /from public\.session_scores ss\s+where ss\.session_id = p_session_id\s+and \(\s*ss\.owner_user_id = \(select auth\.uid\(\)\)\s+or ss\.scored_by_user_id = \(select auth\.uid\(\)\)\s*\)/
  )
  assert.match(
    helperMigration.sql,
    /revoke all on function public\.can_access_game_session\(uuid\) from public, anon;/
  )
})

test('join_session_by_code looks the code up server-side and seats the caller once', () => {
  const fn = functionStatement(
    helperMigration.sql,
    /create or replace function public\.join_session_by_code\(p_join_code text\)/
  )

  assert.match(fn, /security definer\s+set search_path = ''/)
  assert.match(fn, /if v_user_id is null then\s+raise exception 'User not authenticated';/)
  assert.match(
    fn,
    /from public\.game_sessions gs\s+where gs\.join_code = v_join_code\s+order by gs\.created_at desc, gs\.id\s+limit 1;\s+if not found then\s+return null;\s+end if;/
  )
  assert.match(
    fn,
    /insert into public\.session_players \(session_id, user_id\)\s+select v_session_id, v_user_id\s+where not exists \(/
  )
  assert.match(
    fn,
    /jsonb_build_object\(\s*'id', v_session_id,\s*'join_code', v_session_join_code,\s*'created_by', v_session_created_by\s*\)/
  )
  assert.match(
    helperMigration.sql,
    /revoke all on function public\.join_session_by_code\(text\) from public, anon;/
  )
})

// ---------- 20261210120100: member-scoped RLS ----------

test('session RLS migration drops every existing policy on both tables by catalog lookup', () => {
  assert.match(
    rlsMigration.sql,
    /from pg_policies pol\s+where pol\.schemaname = 'public'\s+and pol\.tablename in \('game_sessions', 'session_players'\)/
  )
  assert.match(rlsMigration.sql, /'drop policy %I on %I\.%I'/)
  assert.match(rlsMigration.sql, /alter table public\.game_sessions enable row level security;/)
  assert.match(rlsMigration.sql, /alter table public\.session_players enable row level security;/)
})

test('game_sessions and session_players reads are scoped to the table', () => {
  assert.doesNotMatch(rlsMigration.sql, /using \(true\)/)
  assert.match(
    rlsMigration.sql,
    /create policy game_sessions_select_member\s+on public\.game_sessions\s+for select\s+to authenticated\s+using \(\s*created_by = \(select auth\.uid\(\)\)\s+or public\.can_access_game_session\(id\)\s*\);/
  )
  assert.match(
    rlsMigration.sql,
    /create policy session_players_select_member\s+on public\.session_players\s+for select\s+to authenticated\s+using \(\s*user_id = \(select auth\.uid\(\)\)\s+or public\.can_access_game_session\(session_id\)\s*\);/
  )
})

test('only the creator can seat themselves directly; nobody can update session_players', () => {
  assert.match(
    rlsMigration.sql,
    /create policy session_players_insert_creator_self\s+on public\.session_players\s+for insert\s+to authenticated\s+with check \(\s*user_id = \(select auth\.uid\(\)\)\s+and exists \(\s*select 1\s+from public\.game_sessions gs\s+where gs\.id = session_players\.session_id\s+and gs\.created_by = \(select auth\.uid\(\)\)\s*\)\s*\);/
  )
  assert.doesNotMatch(rlsMigration.sql, /on public\.session_players\s+for update/)
  assert.doesNotMatch(rlsMigration.sql, /on public\.session_players\s+for all/)
})

test('join codes get a unique index, after a duplicate check', () => {
  const duplicateCheck = rlsMigration.sql.indexOf('group by gs.join_code')
  const index = rlsMigration.sql.indexOf(
    'create unique index if not exists game_sessions_join_code_key'
  )
  assert.ok(duplicateCheck > 0, 'expected a duplicate join-code check')
  assert.ok(index > duplicateCheck, 'expected the unique index after the duplicate check')
})

test('no later migration reopens game_sessions or session_players policies', () => {
  assert.equal(
    latestMigrationMatching(/create policy \w+\s+on public\.(game_sessions|session_players)\b/),
    rlsMigration.name
  )
})

// ---------- 20261210120200: session_scores write guards ----------

test('session_scores inserts are limited to the caller\'s own unlocked seat in a session they belong to', () => {
  assert.match(
    scoreGuardMigration.sql,
    /create policy session_scores_insert_own_seat\s+on public\.session_scores\s+for insert\s+to authenticated\s+with check \(\s*scored_by_user_id = \(select auth\.uid\(\)\)\s+and owner_user_id = \(select auth\.uid\(\)\)\s+and not coalesce\(game_locked, false\)\s+and not coalesce\(included_in_stats, false\)\s+and \(\s*exists \(\s*select 1\s+from public\.session_players sp\s+where sp\.session_id = session_scores\.session_id\s+and sp\.user_id = \(select auth\.uid\(\)\)\s*\)\s+or exists \(\s*select 1\s+from public\.game_sessions gs\s+where gs\.id = session_scores\.session_id\s+and gs\.created_by = \(select auth\.uid\(\)\)\s*\)\s*\)\s*\);/
  )
})

test('session_scores insert policies are replaced by catalog lookup, and a FOR ALL policy stops the migration', () => {
  assert.match(
    scoreGuardMigration.sql,
    /and pol\.tablename = 'session_scores'\s+and pol\.cmd = 'ALL'\s+and pol\.permissive = 'PERMISSIVE'\s+\) then\s+raise exception/
  )
  assert.match(
    scoreGuardMigration.sql,
    /and pol\.tablename = 'session_scores'\s+and pol\.cmd = 'INSERT'\s+loop\s+execute format\('drop policy %I on public\.session_scores', existing_policy\.policyname\);/
  )
  assert.equal(
    latestMigrationMatching(/on public\.session_scores\s+for insert/),
    scoreGuardMigration.name
  )
})

test('one row per player seat and per guest entry', () => {
  assert.match(
    scoreGuardMigration.sql,
    /create unique index if not exists session_scores_one_player_seat_per_session\s+on public\.session_scores \(session_id, owner_user_id\)\s+where owner_user_id is not null\s+and guest_profile_id is null\s+and guest_entry_id is null;/
  )
  assert.match(
    scoreGuardMigration.sql,
    /create unique index if not exists session_scores_one_row_per_guest_entry\s+on public\.session_scores \(session_id, guest_entry_id\)\s+where guest_entry_id is not null;/
  )
  // Duplicates abort the migration with a message instead of failing inside
  // CREATE INDEX (or being deleted silently).
  assert.match(
    scoreGuardMigration.sql,
    /group by ss\.session_id, ss\.owner_user_id\s+having count\(\*\) > 1\s+\) then\s+raise exception/
  )
  assert.match(
    scoreGuardMigration.sql,
    /group by ss\.session_id, ss\.guest_entry_id\s+having count\(\*\) > 1\s+\) then\s+raise exception/
  )
})

test('the write guard only polices API roles', () => {
  const fn = functionStatement(
    scoreGuardMigration.sql,
    /create or replace function public\.session_scores_guard_writes\(\)/
  )

  assert.doesNotMatch(fn, /security definer/)
  assert.match(
    fn,
    /begin\s+if current_user not in \('authenticated', 'anon'\) then\s+return new;\s+end if;/
  )
  assert.match(
    scoreGuardMigration.sql,
    /create trigger session_scores_guard_writes\s+before insert or update on public\.session_scores\s+for each row\s+execute function public\.session_scores_guard_writes\(\);/
  )
})

test('the write guard refuses inserts into a finished game', () => {
  const fn = functionStatement(
    scoreGuardMigration.sql,
    /create or replace function public\.session_scores_guard_writes\(\)/
  )

  assert.match(
    fn,
    /if tg_op = 'INSERT' then\s+if exists \(\s*select 1\s+from public\.session_scores ss\s+where ss\.session_id = new\.session_id\s+and coalesce\(ss\.game_locked, false\)\s*\) then\s+raise exception 'This game is finished\. Ask the host to reopen it before changing scores\.'\s+using errcode = 'VSFIN';/
  )
})

test('the write guard keeps locked rows locked unless reopen_finished_game set its flag', () => {
  const fn = functionStatement(
    scoreGuardMigration.sql,
    /create or replace function public\.session_scores_guard_writes\(\)/
  )

  assert.match(
    fn,
    /if coalesce\(old\.game_locked, false\)\s+and coalesce\(current_setting\('app\.score_lifecycle', true\), ''\) <> 'reopen'\s+and \(\s*not coalesce\(new\.game_locked, false\)\s+or new\.duke_slug is distinct from old\.duke_slug\s+or new\.inputs is distinct from old\.inputs\s+or new\.score_total is distinct from old\.score_total\s+or new\.draft_duke_slug is distinct from old\.draft_duke_slug\s+or new\.draft_inputs is distinct from old\.draft_inputs\s+or new\.draft_score_total is distinct from old\.draft_score_total\s*\)\s+then\s+raise exception 'This game is finished\. Ask the host to reopen it before changing scores\.'\s+using errcode = 'VSFIN';/
  )
})

test('the write guard stops rows moving between games or being re-pointed at another player', () => {
  const fn = functionStatement(
    scoreGuardMigration.sql,
    /create or replace function public\.session_scores_guard_writes\(\)/
  )

  assert.match(
    fn,
    /if new\.session_id is distinct from old\.session_id then\s+raise exception 'A score cannot be moved to another game\.'\s+using errcode = '42501';/
  )
  assert.match(
    fn,
    /if new\.owner_user_id is not null\s+and new\.guest_profile_id is null\s+and new\.guest_entry_id is null\s+and \(\s*new\.owner_user_id is distinct from old\.owner_user_id\s+or old\.guest_profile_id is not null\s+or old\.guest_entry_id is not null\s*\)\s+then\s+raise exception 'A score cannot be reassigned to another player\.'\s+using errcode = '42501';/
  )
})

test('reopen_finished_game sets the lifecycle flag right before it unlocks rows, and is the latest definition', () => {
  const fn = functionStatement(
    scoreGuardMigration.sql,
    /create or replace function public\.reopen_finished_game\(p_session_id uuid\)/
  )

  assert.match(
    fn,
    /perform set_config\('app\.score_lifecycle', 'reopen', true\);\s+update public\.session_scores\s+set\s+game_locked = false,/
  )
  assert.match(fn, /if session_creator <> auth\.uid\(\) then\s+raise exception 'Only the session creator can reopen this game\.';/)
  assert.equal(
    latestMigrationMatching(/create or replace function public\.reopen_finished_game\(/),
    scoreGuardMigration.name
  )
})

test('the SQLSTATE the guard raises is the one the app listens for', () => {
  const errorsSource = fs.readFileSync(path.join(process.cwd(), 'lib', 'postgres-errors.ts'), 'utf8')
  assert.match(errorsSource, /export const GAME_FINISHED_SQLSTATE = 'VSFIN'/)
})

// ---------- 20261210120300: guest claim codes ----------

test('claim codes live in a private table the API cannot reach', () => {
  assert.match(
    claimMigration.sql,
    /create table if not exists private\.guest_claim_codes \(\s*guest_profile_id uuid primary key\s+references public\.guest_profiles\(id\) on delete cascade,\s*code_hash text not null,/
  )
  assert.match(
    claimMigration.sql,
    /revoke all on table private\.guest_claim_codes from public, anon, authenticated;/
  )
})

test('issue_guest_claim_code is owner-only and stores only a bcrypt hash', () => {
  const fn = functionStatement(
    claimMigration.sql,
    /create or replace function public\.issue_guest_claim_code\(p_guest_profile_id uuid\)/
  )

  assert.match(fn, /security definer\s+set search_path = ''/)
  assert.match(
    fn,
    /if not found or v_guest_owner is distinct from v_user_id then\s+raise exception/
  )
  assert.match(fn, /v_random := extensions\.gen_random_bytes\(8\);/)
  assert.match(fn, /extensions\.crypt\(v_code, extensions\.gen_salt\('bf', 8\)\)/)
  assert.match(fn, /v_expires_at timestamptz := now\(\) \+ interval '7 days';/)
})

test('claim_guest_profile needs a valid, unexpired code unless the guest is linked to the caller', () => {
  const fn = functionStatement(
    claimMigration.sql,
    /create function public\.claim_guest_profile\(\s*p_public_player_id text,\s*p_claim_code text\s*\)/
  )

  assert.match(fn, /security definer\s+set search_path = ''/)
  assert.match(
    fn,
    /if v_guest\.linked_user_id is distinct from v_user_id then\s+if v_normalized_claim_code = '' then\s+raise exception/
  )
  assert.match(
    fn,
    /if v_code_hash is null\s+or v_code_expires_at < now\(\)\s+or v_code_hash <> extensions\.crypt\(v_normalized_claim_code, v_code_hash\)\s+then\s+raise exception/
  )
  // The code check runs before any score row is moved.
  assert.ok(
    fn.indexOf('v_code_hash <> extensions.crypt') < fn.indexOf('update public.session_scores'),
    'claim code must be verified before scores move'
  )
  // Guards carried over from 20260811180747.
  assert.match(fn, /if v_match_count > 1 then\s+raise exception/)
  assert.match(fn, /join public\.session_scores own_row\s+on own_row\.session_id = guest_row\.session_id/)
})

test('the old display-name overload is dropped and the one-argument form sends no code', () => {
  assert.match(claimMigration.sql, /drop function if exists public\.claim_guest_profile\(text, text\);/)
  const wrapper = functionStatement(
    claimMigration.sql,
    /create or replace function public\.claim_guest_profile\(\s*p_public_player_id text\s*\)/
  )
  assert.match(wrapper, /return public\.claim_guest_profile\(p_public_player_id, null::text\);/)
  assert.equal(
    latestMigrationMatching(/function public\.claim_guest_profile\(/),
    claimMigration.name
  )
})

// ---------- 20261210120400: add-player check order ----------

test('add_player_to_session_verified checks the caller\'s seat before comparing the password', () => {
  const fn = functionStatement(
    addPlayerMigration.sql,
    /create or replace function public\.add_player_to_session_verified\(/
  )

  const membershipCheck = fn.indexOf('from public.session_players sp')
  const finishedCheck = fn.indexOf("using errcode = 'VSFIN'")
  const passwordCheck = fn.indexOf('extensions.crypt(p_target_password')
  assert.ok(membershipCheck > 0 && passwordCheck > 0, 'expected both checks')
  assert.ok(membershipCheck < finishedCheck, 'membership check must come before the finished check')
  assert.ok(finishedCheck < passwordCheck, 'finished check must come before the password check')
})

test('a wrong password and a session the caller is not in give the same answer', () => {
  const fn = functionStatement(
    addPlayerMigration.sql,
    /create or replace function public\.add_player_to_session_verified\(/
  )

  assert.match(
    fn,
    /v_not_added_message constant text :=\s+'Could not add that player\. Check their password and try again\.';/
  )
  const sameAnswer = fn.match(/raise exception '%', v_not_added_message;/g) ?? []
  assert.equal(sameAnswer.length, 2, 'membership and password failures share one message')
  assert.match(
    fn,
    /if v_target_encrypted_password is null\s+or v_target_encrypted_password <> extensions\.crypt\(p_target_password, v_target_encrypted_password\)\s+then\s+raise exception '%', v_not_added_message;/
  )
  assert.doesNotMatch(fn, /Incorrect password for that player/)
  assert.doesNotMatch(fn, /Only players in this session can add others/)
  assert.equal(
    latestMigrationMatching(/function public\.add_player_to_session_verified\(/),
    addPlayerMigration.name
  )
})

// ---------- 20261210120500: guest average score ----------

test('get_profile_dashboard returns avgScore for each shared guest profile', () => {
  const fn = functionStatement(
    dashboardMigration.sql,
    /create or replace function public\.get_profile_dashboard\(\)/
  )

  assert.match(
    fn,
    /guest_rows as \(\s*select\s+rs\.guest_profile_id,\s+rs\.duke_slug,\s+rs\.total_score,\s+rs\.placement\s+from ranked_scores rs/
  )
  assert.match(fn, /round\(avg\(gr\.total_score\), 2\) as avg_score,/)
  assert.match(fn, /'totalGames', coalesce\(gs\.total_games, 0\),\s+'avgScore', gs\.avg_score,/)
  assert.equal(
    latestMigrationMatching(/create or replace function public\.get_profile_dashboard\(/),
    dashboardMigration.name
  )
})

// SQL tests for the second batch of 2026-12-10 hardening migrations
// (supabase/migrations/20261210075503 .. 20261210075614), plus a check across
// every migration that no function keeps a stale overload.
//
// Same habits as session-access-hardening-migrations.test.js: patterns join
// tokens with \s+, and each block checks that the file it reads still holds
// the latest definition.

const fs = require('fs')
const path = require('path')
const process = require('node:process')
const test = require('node:test')
const assert = require('node:assert/strict')
const {
  functionStatement,
  latestMigrationMatching,
  listMigrationNames,
  liveFunctionOverloads,
  readMigration,
  staleFunctionOverloads,
} = require('./migration-sql-helpers.js')

const finishMigration = readMigration(/^\d+_finish_game_keeps_departed_seats\.sql$/)
const accountMigration = readMigration(/^\d+_fix_history_removal_and_account_deletion\.sql$/)
// 20261210094612 redefines the finish functions and delete_account_data with
// one change each (detached guest seats); the rest of each body carries over.
const detachedMigration = readMigration(/^\d+_detached_guest_seats_have_no_owner\.sql$/)
const searchMigration = readMigration(/^\d+_scope_addable_profile_search\.sql$/)

function readSource(...parts) {
  return fs.readFileSync(path.join(process.cwd(), ...parts), 'utf8').replace(/\r\n/g, '\n')
}

const finishFunctions = [
  ['finish_game', /create or replace function public\.finish_game\(p_session_id uuid\)/],
  ['finish_game_with_tiebreak', /create or replace function public\.finish_game_with_tiebreak\(/],
]

// ---------- 20261210075503: finish keeps departed seats ----------

for (const [name, header] of finishFunctions) {
  test(`${name} leaves a game that already has locked rows alone`, () => {
    const fn = functionStatement(detachedMigration.sql, header)

    assert.match(
      fn,
      /raise exception 'Only the session creator can finish this game\.';\s+end if;\s+if exists \(\s+select 1\s+from public\.session_scores ss\s+where ss\.session_id = p_session_id\s+and coalesce\(ss\.game_locked, false\)\s+\) then\s+return;\s+end if;\s+select\s+count\(\*\)::int as participant_count\s+into session_player_count/
    )
  })

  test(`${name} keeps an ownerless seat's recap name and leaves it out of stats`, () => {
    const fn = functionStatement(finishMigration.sql, header)

    assert.match(
      fn,
      /game_locked = true,\s+included_in_stats = not \(\s+ss\.owner_user_id is null\s+and ss\.guest_profile_id is null\s+\),\s+recap_player_name = case\s+when ss\.owner_user_id is null and ss\.recap_player_name is not null\s+then ss\.recap_player_name\s+else ranked_scores\.next_recap_player_name\s+end,\s+recap_player_id = case\s+when ss\.owner_user_id is null and ss\.recap_player_name is not null\s+then ss\.recap_player_id\s+else ranked_scores\.next_recap_player_id\s+end,/
    )
    assert.doesNotMatch(fn, /included_in_stats = true/)
  })

  test(`${name} still counts an ownerless row as a seat`, () => {
    const fn = functionStatement(finishMigration.sql, header)

    // reopen_finished_game keeps these rows ready, so counting them never
    // blocks a finish; dropping them from the count would let a finish skip
    // a real player who has not saved.
    assert.match(
      fn,
      /or not exists \(\s+select 1\s+from public\.session_players sp\s+where sp\.session_id = ss\.session_id\s+and sp\.user_id = ss\.owner_user_id\s+\)\s+\);/
    )
  })

  test(`${name} never counts a seat with a guest entry id but no guest profile`, () => {
    const fn = functionStatement(detachedMigration.sql, header)
    assert.match(
      fn,
      /included_in_stats = \(\s+ss\.guest_profile_id is not null\s+or \(ss\.owner_user_id is not null and ss\.guest_entry_id is null\)\s+\),/
    )
    // The rule it replaced, and nothing else, differs from 20261210075503.
    const before = functionStatement(finishMigration.sql, header)
    assert.equal(
      fn.replace(/included_in_stats = \([\s\S]*?\),\n    recap_player_name/, ''),
      before.replace(/included_in_stats = not \([\s\S]*?\),\n    recap_player_name/, '')
    )
  })

  test(`${name} is defined last by the detached-seats migration`, () => {
    assert.equal(latestMigrationMatching(header), detachedMigration.name)
  })
}

test('games already stuck after a reopen get their ownerless rows brought up to date', () => {
  assert.match(
    finishMigration.sql,
    /update public\.session_scores ss\s+set confirmed_revision = coalesce\(gs\.score_revision, 1\)\s+from public\.game_sessions gs\s+where gs\.id = ss\.session_id\s+and ss\.owner_user_id is null\s+and ss\.duke_slug is not null\s+and not coalesce\(ss\.game_locked, false\)\s+and coalesce\(ss\.confirmed_revision, 0\) <> coalesce\(gs\.score_revision, 1\);/
  )
})

// ---------- 20261210075548: leave flows and account deletion ----------

test('game_sessions.created_by sets null on profile delete, so finished games outlive their host', () => {
  assert.match(
    accountMigration.sql,
    /where con\.contype = 'f'\s+and con\.conrelid = 'public\.game_sessions'::regclass\s+and att\.attname = 'created_by'\s+loop\s+execute format\('alter table public\.game_sessions drop constraint %I', existing_key\.conname\);/
  )
  assert.match(accountMigration.sql, /alter table public\.game_sessions\s+alter column created_by drop not null;/)
  assert.match(
    accountMigration.sql,
    /add constraint game_sessions_created_by_fkey\s+foreign key \(created_by\)\s+references public\.profiles\(id\)\s+on delete set null\s+not valid;/
  )
})

// With created_by nullable, `session_creator <> auth.uid()` is null for a game
// with no creator, and plpgsql skips the raise. Every creator-only function
// has to refuse a missing creator before it compares.
test('every live creator check refuses a game with no creator first', () => {
  const checked = []
  for (const [functionName, signatures] of liveFunctionOverloads()) {
    for (const file of new Set(signatures.values())) {
      const { sql } = readMigration(new RegExp(`^${file.replace(/\./g, '\\.')}$`))
      const header = new RegExp(
        `create\\s+(?:or\\s+replace\\s+)?function\\s+(?:public\\.)?"?${functionName}"?\\s*\\(`,
        'gi'
      )
      const starts = [...sql.matchAll(header)].map((match) => match.index)
      if (starts.length === 0) continue
      const rest = sql.slice(starts.at(-1) + 1)
      const next = rest.search(/\ncreate\s+(?:or\s+replace\s+)?function\s/i)
      const body = next === -1 ? rest : rest.slice(0, next)

      const compare = body.search(/session_creator\s*(?:<>|!=)\s*auth\.uid\(\)/)
      if (compare === -1) continue
      const nullCheck = body.search(/if session_creator is null then\s+raise exception/)
      assert.ok(
        nullCheck !== -1 && nullCheck < compare,
        `${functionName} (${file}) compares the creator without refusing a missing one first`
      )
      checked.push(functionName)
    }
  }
  for (const name of ['finish_game', 'finish_game_with_tiebreak', 'reopen_finished_game']) {
    assert.ok(checked.includes(name), `Expected the check to cover ${name}; covered ${checked.join(', ')}`)
  }
})

for (const [name, header] of [
  ['leave_game', /create or replace function public\.leave_game\(p_session_id uuid\)/],
  ['leave_all_games', /create or replace function public\.leave_all_games\(\)/],
]) {
  test(`${name} finds the caller's seat by owner and guest ids, not player_name`, () => {
    const fn = functionStatement(accountMigration.sql, header)

    assert.doesNotMatch(fn, /player_name is null/)
    assert.match(
      fn,
      /owner_user_id = null,\s+scored_by_user_id = null,\s+player_name = null,\s+recap_player_name = 'Mx\. Doe',/
    )
    const ownSeat = fn.match(
      /ss\.owner_user_id = auth\.uid\(\)\s+and ss\.guest_profile_id is null\s+and ss\.guest_entry_id is null\s+and (not )?coalesce\(ss\.game_locked, false\)/g
    )
    assert.equal(ownSeat?.length, 2, 'Expected the anonymize and delete statements to use the own-seat predicate')
    assert.equal(latestMigrationMatching(header), accountMigration.name)
  })
}

test('owner_user_id sets null on profile delete, replacing any earlier key by catalog lookup', () => {
  assert.match(
    accountMigration.sql,
    /where con\.contype = 'f'\s+and con\.conrelid = 'public\.session_scores'::regclass\s+and att\.attname = 'owner_user_id'\s+loop\s+execute format\('alter table public\.session_scores drop constraint %I', existing_key\.conname\);/
  )
  assert.match(
    accountMigration.sql,
    /add constraint session_scores_owner_user_id_fkey\s+foreign key \(owner_user_id\)\s+references public\.profiles\(id\)\s+on delete set null\s+not valid;/
  )
  assert.equal(
    latestMigrationMatching(/foreign key \(owner_user_id\)\s+references public\.profiles\(id\)/),
    accountMigration.name
  )
})

test('the scored_by default no longer refills an editor that an update cleared', () => {
  // Without this, the profile key's SET NULL on scored_by_user_id was undone
  // by the refill from owner_user_id, and deleting a profile failed.
  const fn = functionStatement(
    accountMigration.sql,
    /create or replace function public\.session_scores_default_scored_by\(\)/
  )

  assert.match(fn, /set search_path = ''/)
  assert.match(
    fn,
    /if new\.scored_by_user_id is null\s+and \(tg_op = 'INSERT' or old\.scored_by_user_id is null\)\s+then\s+new\.scored_by_user_id := new\.owner_user_id;/
  )
  assert.equal(
    latestMigrationMatching(/create or replace function public\.session_scores_default_scored_by\(/),
    accountMigration.name
  )
})

test('delete_account_data runs every database step in one function, service role only', () => {
  const fn = functionStatement(
    detachedMigration.sql,
    /create or replace function public\.delete_account_data\(p_user_id uuid\)/
  )

  assert.match(fn, /returns void\s+language plpgsql\s+security definer\s+set search_path = ''/)
  assert.doesNotMatch(fn, /player_name is null/)
  assert.match(
    detachedMigration.sql,
    /revoke all on function public\.delete_account_data\(uuid\) from public, anon, authenticated;\s+grant execute on function public\.delete_account_data\(uuid\) to service_role;/
  )

  // Own seats: anonymous in finished games, removed elsewhere.
  assert.match(
    fn,
    /owner_user_id = null,\s+scored_by_user_id = null,\s+player_name = null,\s+recap_player_name = 'Mx\. Doe',\s+recap_player_id = 'Mx\. Doe',\s+included_in_stats = false,\s+updated_at = now\(\)\s+where ss\.owner_user_id = p_user_id\s+and ss\.guest_profile_id is null\s+and ss\.guest_entry_id is null\s+and coalesce\(ss\.game_locked, false\);/
  )

  // Guest seats the user entered stay in finished games with no owner.
  assert.match(
    fn,
    /set\s+owner_user_id = null,\s+scored_by_user_id = case when ss\.scored_by_user_id = p_user_id then null else ss\.scored_by_user_id end,\s+updated_at = now\(\)\s+where ss\.owner_user_id = p_user_id\s+and \(ss\.guest_profile_id is not null or ss\.guest_entry_id is not null\)\s+and coalesce\(ss\.game_locked, false\);/
  )
  assert.match(
    fn,
    /delete from public\.session_scores ss\s+where ss\.owner_user_id = p_user_id\s+and \(ss\.guest_profile_id is not null or ss\.guest_entry_id is not null\)\s+and not coalesce\(ss\.game_locked, false\);/
  )

  // A detached guest seat loses its owner and editor, whether or not it has a
  // guest entry id: it is nobody's own seat (20261210094612).
  assert.match(
    fn,
    /guest_profile_id = null,\s+owner_user_id = null,\s+scored_by_user_id = null,\s+included_in_stats = false,\s+updated_at = now\(\)\s+where ss\.guest_profile_id = any \(v_guest_ids\)\s+and coalesce\(ss\.game_locked, false\);/
  )

  // The profile goes last, after every row that points at it.
  assert.match(
    fn,
    /delete from public\.solo_game_results where owner_user_id = p_user_id;\s+delete from public\.profiles where id = p_user_id;\s+end;/
  )
  assert.equal(
    latestMigrationMatching(/create or replace function public\.delete_account_data\(/),
    detachedMigration.name
  )
})

// ---------- 20261210075614: profile search and display names ----------

test('search_addable_profiles needs a seat at the table before it searches', () => {
  const fn = functionStatement(
    searchMigration.sql,
    /create or replace function public\.search_addable_profiles\(/
  )

  assert.match(fn, /security definer\s+set search_path = ''/)
  const membership = fn.search(/raise exception 'Join this game before adding players to it\.';/)
  const firstQuery = fn.search(/return query/)
  assert.ok(membership > 0 && membership < firstQuery, 'Expected the seat check before the search')
  assert.match(
    fn,
    /from public\.session_players sp\s+where sp\.session_id = p_session_id\s+and sp\.user_id = v_user_id\s+\)\s+or exists \(\s+select 1\s+from public\.game_sessions gs\s+where gs\.id = p_session_id\s+and gs\.created_by = v_user_id/
  )
  assert.equal(
    latestMigrationMatching(/function public\.search_addable_profiles\(/),
    searchMigration.name
  )
})

test('search_addable_profiles needs three characters and treats %, _ and \\ literally', () => {
  const fn = functionStatement(
    searchMigration.sql,
    /create or replace function public\.search_addable_profiles\(/
  )

  assert.match(fn, /if char_length\(v_query\) < 3 then\s+return;\s+end if;/)
  assert.match(
    fn,
    /v_pattern := '%'\s+\|\| replace\(replace\(replace\(v_query, '\\', '\\\\'\), '%', '\\%'\), '_', '\\_'\)\s+\|\| '%';/
  )
  assert.equal(fn.match(/ilike v_pattern escape '\\'/g)?.length, 4)
  assert.doesNotMatch(fn, /ilike '%' \|\|/)
})

test('display names that are email addresses become Player, now and on every later write', () => {
  const emailShape = String.raw`'^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'`
  const escaped = emailShape.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

  assert.match(
    searchMigration.sql,
    new RegExp(
      String.raw`if btrim\(coalesce\(new\.display_name, ''\)\) ~\* ${escaped} then\s+new\.display_name := 'Player';`
    )
  )
  assert.match(
    searchMigration.sql,
    /create trigger profiles_mask_email_display_name\s+before insert or update of display_name on public\.profiles\s+for each row\s+execute function public\.profiles_mask_email_display_name\(\);/
  )
  assert.match(
    searchMigration.sql,
    new RegExp(
      String.raw`update public\.profiles\s+set display_name = 'Player'\s+where btrim\(coalesce\(display_name, ''\)\) ~\* ${escaped};`
    )
  )
})

test('the app asks for three characters before searching, matching the server', () => {
  const searchSource = readSource('lib', 'addable-profile-search.ts')
  const screenSource = readSource('app', 'guest-player.tsx')

  assert.match(searchSource, /export const MIN_ADDABLE_PROFILE_QUERY_LENGTH = 3\n/)
  assert.match(searchSource, /if \(!isAddableProfileQueryLongEnough\(trimmed\)\) return \[\]/)
  assert.match(
    screenSource,
    /if \(!isAddableProfileQueryLongEnough\(query\)\) \{\s+Alert\.alert\(\s+'Keep typing',/
  )
  const guard = screenSource.indexOf('isAddableProfileQueryLongEnough(query)')
  const call = screenSource.indexOf('await searchAddableProfiles(query, effectiveSessionId)')
  assert.ok(guard > 0 && guard < call, 'Expected the length check before the search call')
})

test('new profiles never take the email address as their display name', () => {
  const profileSource = readSource('lib', 'profile.ts')
  const createUserSource = readSource('app', 'create-user.tsx')

  assert.match(profileSource, /display_name: displayName \|\| 'Player',/)
  assert.doesNotMatch(profileSource, /user\.email \|\|/)
  assert.match(
    createUserSource,
    /if \(!safeName \|\| !safeEmail \|\| !password\) \{\s+Alert\.alert\('Missing info', 'Enter a display name, email and password\.'\)/
  )
})

// ---------- Every migration: no stale function overloads ----------

// The one exception is deliberate: claim codes ship in two parts. The
// additive file defines claim_guest_profile(text, text), and the Phase B file
// after it narrows only the one-argument form that older builds call.
test('no public function keeps an overload that a later migration left behind', () => {
  assert.deepEqual(
    staleFunctionOverloads().map(({ functionName, signature, file, latestFile }) => [
      functionName,
      signature,
      file.replace(/^\d+_/, ''),
      latestFile.replace(/^\d+_/, ''),
    ]),
    [['claim_guest_profile', 'text,text', 'add_guest_claim_codes.sql', 'require_guest_claim_code.sql']]
  )
})

test('the overload check would have caught the old two-argument claim_guest_profile', () => {
  const beforeClaimCodes = listMigrationNames().filter(
    (name) => !/_(add_guest_claim_codes|require_guest_claim_code)\.sql$/.test(name)
  )

  assert.deepEqual(
    staleFunctionOverloads(beforeClaimCodes).map(({ functionName, signature, file }) => [
      functionName,
      signature,
      file,
    ]),
    [['claim_guest_profile', 'text,text', '20260427234500_claim_guest_profile.sql']]
  )
})

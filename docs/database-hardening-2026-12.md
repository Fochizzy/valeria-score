# Database hardening, December 2026

Fourteen migrations that tighten who can read and write sessions and scores,
fix history removal and account deletion, keep finished games whole, and
limit profile search, plus the app and edge-function changes they need. The seven migrations that older app
builds tolerate (Phase A) were applied to production on 2026-12-10, and the
additive claim-code file (`20261210081849`, which the app update needs)
followed the same day, as did the four finished-seat fixes
(`20261210094612` to `20261210094802`), which older builds also tolerate.
Not applied yet: the two that need the app update (`20261210120100`,
`20261210120300`). See "Applying" for where things stand, and "Landing the
anonymous-player release" for the order they go in now.

On 2026-12-12 the release branch's own migrations followed:
`20261212062752_serialize_seat_insert_and_finish` first, then
`20261212065700_analytics_use_stored_placement`,
`20261212065854_global_trend_rollups`, `20261212065919_validate_score_inputs`
and `20261212065925_rollup_tables_read_only` (written as 20261210140000,
150000, 160000 and 160100; renamed to the versions production recorded).
`20261210081048_global_input_shares_default_to_zero` was not applied and
must not be: 065700 already carries its zero-share guard, and applying it
afterwards would bring back the score-rank winner.

## The migrations

| File | What it changes | Breaks older app builds? |
| --- | --- | --- |
| `20261210075142_add_session_access_helper_and_join_rpc.sql` | Adds `can_access_game_session(session_id)` (creator, seated player, or score-row owner/editor) and `join_session_by_code(code)`, which looks a code up and seats the caller in one step. Additive. | No |
| `20261210120100_scope_session_rls_to_members.sql` | Replaces every policy on `game_sessions` and `session_players`. Reads are limited to people at the table; only the creator can insert their own `session_players` row (everyone else joins through the RPC); no updates. Turns RLS on for both tables and adds a unique index on `join_code`. | **Yes**: older builds look join codes up directly and can no longer join. |
| `20261210075246_guard_session_score_writes.sql` | New `session_scores` insert policy (own seat or a guest seat you enter, in a session you belong to, unlocked). Unique indexes for one row per player seat and per guest entry. A write guard trigger: no inserts into finished games; a locked row keeps its score, draft and result (placement, winner, stats flag, confirmed revision, recap name) unless `reopen_finished_game` unlocks it; rows cannot move between games or be re-pointed at another player. `reopen_finished_game` sets the flag the guard checks, and keeps seats with no owner (the player left or deleted their account) ready for the new revision. | No. Late saves now fail with "This game is finished" instead of reopening the game. |
| `20261210081849_add_guest_claim_codes.sql` | Claiming a guest with a one-time code from the guest's host: new `issue_guest_claim_code` (7-day expiry, only a hash stored in `private.guest_claim_codes`) and `claim_guest_profile(p_public_player_id, p_claim_code)`. Guests already linked to the caller need no code. Drops the older `claim_guest_profile(p_display_name, p_public_player_id)` overload, which no migration had removed and no released build calls. Leaves the one-argument form alone. | No. Released builds only call the one-argument form. The app update needs this file. |
| `20261210120300_require_guest_claim_code.sql` | The one-argument `claim_guest_profile(p_public_player_id)` runs the two-argument checks with no code, so only guests already linked to the caller can be claimed through it. | **Yes**: older builds cannot send a code, so their claims of unlinked guests fail with an "ask the host for a claim code" message. |
| `20261210075335_add_player_checks_membership_first.sql` | `add_player_to_session_verified` checks that the caller is at the table before it compares the password, and gives one message for a wrong password, a missing session or a session the caller is not in. Refuses to add players to a finished game. | No |
| `20261210075404_profile_dashboard_guest_avg_score.sql` | `get_profile_dashboard` returns `avgScore` for each shared guest profile (null when the guest has no finished games). | No |
| `20261210075503_finish_game_keeps_departed_seats.sql` | `finish_game` and `finish_game_with_tiebreak` leave a game that already has locked rows alone (a second finish used to re-rank it and could undo a tiebreak). A seat with no owner keeps its recap name and stays out of stats when a reopened game is finished again. Brings ownerless rows in already-reopened games up to the current revision, so those games can be finished. | No |
| `20261210075548_fix_history_removal_and_account_deletion.sql` | `leave_game` and `leave_all_games` find the caller's seat by owner and guest ids, so added and claimed seats are included; anonymized seats also drop `scored_by_user_id`. `session_scores.owner_user_id` now sets null on profile delete instead of cascading. New `delete_account_data(p_user_id)`, service role only, does every database step of account deletion in one transaction and keeps finished games' seats (anonymous own seat; guest seats the user entered stay with no owner). The `scored_by` default trigger no longer refills an editor that an update cleared (with both keys set null, it made every profile delete fail). `game_sessions.created_by` becomes nullable and sets null on profile delete instead of cascading, so a deleted host's finished games stay; every creator-only function already refuses a game with no creator. | No. A null `created_by` only appears on finished games of deleted accounts, and the app reads it null-safely. |
| `20261210075614_scope_addable_profile_search.sql` | `search_addable_profiles` needs a seat at the table (session player or creator), at least three characters, and treats `%`, `_` and `\` literally. Display names that are email addresses become `Player`, for stored names and on every later write (a trigger on `profiles`). | No. Older builds get no results for one- or two-character searches. |
| `20261210094612_detached_guest_seats_have_no_owner.sql` | A guest seat detached from a deleted guest has no owner or editor, and finish never counts a seat with a guest entry id but no guest profile; reopen keeps such seats ready. Repairs finished seats already in that shape. Redefines `delete_account_data`, `reopen_finished_game`, `finish_game` and `finish_game_with_tiebreak` with those changes only. | No. |
| `20261210094658_profile_dashboard_counts_every_seat.sql` | `get_profile_dashboard` takes each game's table size from every finished seat (at least the highest placement), so a departed seat no longer gives "Finished #3 of 2". | No. |
| `20261210094716_keep_finished_seats_when_a_guest_is_deleted.sql` | `session_scores_delete_scored_by` only covers unfinished games. A trigger on `guest_profiles` detaches a deleted guest's finished seats (kept under the guest's name, out of stats) and removes its unfinished ones, before any key on `guest_profile_id` acts. Finished seats that already point at a deleted guest are detached the same way. | No. Manage Data's "Delete guest" now leaves finished seats in place. |
| `20261210094802_seat_owners_read_their_games.sql` | `session_scores`' read policy uses `can_access_game_session`, so anyone who owns or entered a seat in a game reads the whole table (a guest claimed after their games finished). | No. |

`20261210120100` needs `20261210075142` applied first, `20261210120300`
needs `20261210081849`, and `20261210075503` should follow `20261210075246` (reopen keeps departed seats ready, finish
relies on it). `20261210094612` redefines functions from `20261210075246`,
`20261210075503` and `20261210075548`, so it goes after them;
`20261210094716` relies on `20261210075222` (on `main`) for the finished-game
condition on the host delete policies. The four finished-seat fixes sort
before `20261210120100` and `20261210120300`, which touch none of the same
functions or policies. The others are independent of each other. None of
`20261210094612` to `20261210094802` touches
`private.rebuild_public_analytics_base`, `private.refresh_duke_input_analytics`
or `private.refresh_global_input_analytics`, which another branch's
`20261212065700_analytics_use_stored_placement` redefines (a static test
holds this).

## App and edge-function changes in the same branch

- Join by code goes through `join_session_by_code` (`lib/sessions.ts`,
  `lib/join-session.ts`).
- Creating a table retries with a new code when the join-code index rejects
  one (`lib/create-session.ts`).
- Committed saves only update unlocked rows, retry a duplicate first save as
  an update, and report a finished game as such (`lib/score-commit.ts`,
  `lib/scores.ts`); the Score screen shows its "Game finished" alert for it.
- Claim codes: a Claim Code button per guest in Manage Data, a Claim Code
  field on Create User, and login passes the code (`lib/claim-guest-flow.ts`,
  `lib/guest-claim-code.ts`). Choosing a Player ID no longer claims a guest
  that is not linked to the account.
- Add Player asks for three characters before searching
  (`lib/addable-profile-search.ts`, `app/guest-player.tsx`). Create User
  requires a display name, and a new profile falls back to `Player`, never
  the email address (`app/create-user.tsx`, `lib/profile.ts`).
- **Edge function** `supabase/functions/delete-account` now calls
  `delete_account_data` and then deletes the auth user, instead of making
  about twenty table calls of its own. CI deploys `supabase/functions/` to
  production on every push to `main`, so this goes live the moment the
  branch merges. It needs `20261210075548` in production first, or account
  deletion fails with a missing-function error.

## Read-only checks to run in production first

Run these in the SQL editor before applying anything. None of them writes.

```sql
-- 1. Every policy on the affected tables. 20261210120100 drops all of them
--    on game_sessions and session_players, so look for any you want to keep.
--    20261210075246 stops if session_scores has a permissive FOR ALL policy.
select tablename, policyname, permissive, cmd, roles, qual, with_check
from pg_policies
where schemaname = 'public'
  and tablename in ('game_sessions', 'session_players', 'session_scores')
order by tablename, cmd, policyname;

-- 2. RLS state, and who owns the SECURITY DEFINER functions. The new helper
--    relies on the function owner bypassing RLS (not forced on these tables).
select relname, relrowsecurity, relforcerowsecurity
from pg_class
where oid in ('public.game_sessions'::regclass,
              'public.session_players'::regclass,
              'public.session_scores'::regclass);

select r.rolname, r.rolbypassrls
from pg_roles r
where r.rolname = (select pg_get_userbyid(p.proowner)
                   from pg_proc p where p.proname = 'leave_game' limit 1);

-- 3. Duplicates. Any row here stops the matching migration with a message.
select join_code, count(*) from public.game_sessions
group by join_code having count(*) > 1;

select session_id, owner_user_id, count(*) from public.session_scores
where owner_user_id is not null and guest_profile_id is null and guest_entry_id is null
group by session_id, owner_user_id having count(*) > 1;

select session_id, guest_entry_id, count(*) from public.session_scores
where guest_entry_id is not null
group by session_id, guest_entry_id having count(*) > 1;

-- 4. Indexes that already exist on these tables.
select tablename, indexname, indexdef from pg_indexes
where schemaname = 'public'
  and tablename in ('game_sessions', 'session_players', 'session_scores')
order by tablename, indexname;

-- 5. Guest rows with no guest_entry_id. The current delete-account function
--    clears guest_profile_id on locked guest rows; on these rows that leaves
--    a second seat for the host, which the new seat index refuses.
--    delete_account_data clears the owner on them as well.
select count(*) from public.session_scores
where guest_profile_id is not null and guest_entry_id is null;

-- 6. Foreign keys that point at profiles or auth.users, with their delete
--    rule (c = cascade, n = set null, a = no action, r = restrict).
--    20261210075548 replaces the keys on session_scores.owner_user_id and
--    game_sessions.created_by, whatever their names, with set-null keys.
select con.conrelid::regclass as table_name, con.conname,
       pg_get_constraintdef(con.oid) as definition, con.confdeltype
from pg_constraint con
where con.contype = 'f'
  and con.confrelid in ('public.profiles'::regclass, 'auth.users'::regclass)
order by 1, 2;

-- 7. Score rows whose owner has no profile. The new owner key is added
--    NOT VALID so these do not block it; delete_account_data never creates
--    more.
select count(*) from public.session_scores ss
where ss.owner_user_id is not null
  and not exists (select 1 from public.profiles p where p.id = ss.owner_user_id);

-- 8. Seats the leave flows used to skip (added or claimed players).
select count(*) from public.session_scores
where owner_user_id is not null and guest_profile_id is null
  and guest_entry_id is null and player_name is not null;

-- 9. Reopened games stuck on an ownerless row; 20261210075503 updates them.
select ss.session_id, count(*) from public.session_scores ss
join public.game_sessions gs on gs.id = ss.session_id
where ss.owner_user_id is null and ss.duke_slug is not null
  and not coalesce(ss.game_locked, false)
  and coalesce(ss.confirmed_revision, 0) <> coalesce(gs.score_revision, 1)
group by ss.session_id;

-- 10. Display names that 20261210075614 will change to 'Player'.
select count(*) from public.profiles
where btrim(coalesce(display_name, '')) ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$';

-- 11. Production-only functions that touch the same data. delete_my_profile
--     is callable by signed-in users and is not in the repo; read what it
--     does. handle_new_user writes the first display name.
select p.proname, pg_get_functiondef(p.oid)
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('delete_my_profile', 'delete_game', 'handle_new_user');
```

## Production check results, 2026-12-10

Run read-only against the production project (Postgres 17.6). 26 games, 69
score rows.

| Check | Result |
| --- | --- |
| Policies | As the repo history leaves them, except two `session_scores` delete policies for the host (guest rows, and added players' rows) that the repo history creates and production lacks (see the last section). The new migrations replace policies by catalog lookup, so names do not matter. |
| RLS and definer owner | RLS on, not forced, on all five tables. Definer functions are owned by `postgres` (bypasses RLS). `private` and `extensions` exist; `pgcrypto` 1.3 is in `extensions`. |
| Duplicates | None: join codes, player seats and guest entries are all unique, so the new unique indexes build. No index name collides. |
| Guest rows without `guest_entry_id` | 0 |
| Foreign keys | Same as the repo history. `session_scores.owner_user_id` cascades (the bug `20261210075548` fixes), and so does **`game_sessions.created_by`**. The first version of `20261210075548` stopped on that; it now changes the key to set null. |
| Score rows whose owner has no profile | 0 |
| Seats the old leave flows skipped | 1 |
| Reopened games stuck on an ownerless row | 0 |
| Email-shaped display names | 0. `handle_new_user` writes the display name from sign-up metadata or an empty string, never the email; only the old client fallback in `lib/profile.ts` could store one. |
| Production-only functions | `delete_my_profile` deletes the caller's profile row and nothing else. No screen calls it now or in the git history. `delete_game` and `delete_guest_profile` only delete the caller's own rows. |
| Function signatures | All 11 functions the new migrations replace have the same arguments, argument names and return types as the repo history, so every `create or replace` applies. |
| Columns and triggers | Same as the repo history. Production also has `profiles_set_updated_at` and eight plain indexes the history does not create; neither conflicts. |
| Migration history | Matches the repo from the drift check's cutoff (`20260525000000`) on. Earlier versions differ by design. |

## Applying

The CI `migration-drift` job compares the repo with production's history in
both directions from its cutoff: it fails on `main` (and on same-repo pull
requests) while a file is in the repo but not in production, **and** while
production has a version with no file in the repo. Local filenames must
carry the version production records.

### Where it stands (2026-12-10)

Phase A (the first seven rows of the migration table, except the claim-code
file, which was split off later) was applied with the Supabase MCP
`apply_migration` tool, in order,
and the files were renamed to the versions production recorded:

| Was | Now (production version) |
| --- | --- |
| `20261210120000` | `20261210075142_add_session_access_helper_and_join_rpc` |
| `20261210120200` | `20261210075246_guard_session_score_writes` |
| `20261210120400` | `20261210075335_add_player_checks_membership_first` |
| `20261210120500` | `20261210075404_profile_dashboard_guest_avg_score` |
| `20261210120600` | `20261210075503_finish_game_keeps_departed_seats` |
| `20261210120700` | `20261210075548_fix_history_removal_and_account_deletion` |
| `20261210120800` | `20261210075614_scope_addable_profile_search` |

After applying, every function these files define had the same body in
production as in a local replay of the repo (an md5 of each body), the new
keys, indexes and triggers were in place, and the Supabase security advisor
showed nothing new beyond the two new RPCs (`join_session_by_code`,
`can_access_game_session`), which signed-in users are meant to call.
Production's function definitions from before Phase A are kept outside the
repo as a rollback reference.

Production also recorded `20261210075222_restore_host_seat_delete_policies`
between them. That migration came from a separate branch
(`claude/nifty-lederberg-4210ba`, merged to `main` on 2026-12-10 as pull
request #1), not this one.

Until this branch is on `main`, the drift job fails on `main`, because
production has eight versions from this branch (Phase A and the claim-code
file) that `main` has no file for. That is expected, and it blocks nothing
but the check.

What changed for users already (everyone still runs a build without this
branch's app changes): a late save into a finished game is refused instead
of reopening it, and shows as a save error until the app update brings the
"Game finished" alert; a quick double first save hits the seat index and
shows a save error until the update retries it as an update; Add Player search needs three characters, and "Delete My
Involvement" now removes or anonymizes the player's seat, not only their
membership. Production's `leave_game` was an older version that only
deleted the `session_players` row.

### Claim codes were split after Phase A

The first plan shipped the app update between Phase A and Phase B. But the
updated app calls `issue_guest_claim_code` and the two-argument
`claim_guest_profile`, which only the claim-code migration created, and that
migration also narrowed the one-argument form older builds rely on. Either
order broke guest claims for someone. The migration is now two files: the
additive `20261210081849` goes in before the app update, and
`20261210120300` (the one-argument change alone) stays in Phase B. A local
check of production as it will be between the two confirmed that the
updated app's claim and join calls work, and that the one-argument claim
behaves as it does today.

`20261210081849_add_guest_claim_codes` was applied on 2026-12-10 (it was
`20261210120250` before production recorded it). Afterwards both new
functions had the same body in production as in the local replay, the
one-argument claim was unchanged, the claim-code table had owner-only
access and no rows, and the advisor's only change was the two new RPCs,
which signed-in users are meant to call, in place of the dropped overload.
Production's dropped display-name overload had a different body from the
repo's copy and was not saved before the drop. No released build and no
other function calls it, so a rollback does not need it.

### Steps

1. Run the checks above and resolve anything they turn up (done on
   2026-12-10; rerun them if production changes before applying).
2. Apply the migrations that are safe for older builds: `20261210075142`,
   `20261210075246`, `20261210075335`, `20261210075404`, `20261210075503`,
   `20261210075548`, `20261210075614`. **Done 2026-12-10.**
3. Apply `20261210081849_add_guest_claim_codes` (safe for older builds).
   The app update must not ship before it. **Done 2026-12-10.**
4. Ship the app changes (`eas update --channel production`; they are
   JavaScript only) and give devices time to pick the update up.
   **Done 2026-12-10:** update group `d39707bf-732c-4341-bd4c-4a3c646f6a16`
   from commit `26c0581` (EAS records it as `a65d814`, its hash before the
   branch's commit email changed; same content), runtime `1.0.0`, Android
   and iOS, published with
   `--environment production` (the worktree has no `.env`; the bundles were
   checked for the production Supabase URL). It replaced the update from
   `3e422a2`, this branch's base, so nothing was rolled back. The app uses
   the default `expo-updates` behaviour: it downloads the update in the
   background on launch and runs it on the next cold start, so each device
   needs two launches. Check adoption on the update's EAS dashboard page
   before step 5.
5. Apply `20261210120100` and `20261210120300`.
6. Run the read-only check under "Finished-seat fixes", then apply the four
   finished-seat fixes in order. They are safe for older builds, so this
   step does not wait for step 5. **Done 2026-12-10**, recorded as
   `20261210094612`, `20261210094658`, `20261210094716` and
   `20261210094802`.
7. If a migration was applied with the Supabase MCP `apply_migration` tool,
   read the versions production recorded (`list_migrations`) and rename the
   local files to match before pushing. Done for every migration applied so
   far; the renamed files are unchanged, so each still matches what
   production ran (`20261210094716`'s header names `20261210130100`, the
   version `20261210094612` had before the rename).
8. Merge to `main` only after all fourteen are in production
   (`20261210075222_restore_host_seat_delete_policies` is already on
   `main`). The merge deploys the new delete-account edge function.

After step 6, check in the app: delete a test guest who played in a
finished game and confirm the game still shows that seat and its winner;
claim a guest whose games finished on another account and confirm Compare
shows the whole table; Profile shows no "Finished #N of M" with N above M.

After step 5, check in the app: join a table by code and by QR link, open
the Game Hub and Compare, save a score twice quickly on a first save, have
the host finish while another device saves, reopen a finished game, add a
registered player with their password, make a guest claim code and redeem
it on a new account. After step 8: use "Delete My Involvement" on a finished
game, then reopen and finish it again as the host; delete a test account
that hosted a finished game with a guest and confirm the other players' seats
are still there.

## Finished-seat fixes (`20261210094612` to `20261210094802`)

Four gaps found while reviewing a stats change, all in how finished games
hold together when someone leaves them:

1. A guest seat detached by an account deletion kept its owner (the player
   who entered it) and was kept out of stats only by `included_in_stats`.
   Reopening and finishing the game again counted it as that player's own
   game. The delete-account edge function deployed from `main` leaves the
   same shape until this branch merges; finish now ignores the shape, so
   those rows stay out of stats, but they keep their owner until then.
2. Profile's table size counted only seats that count in stats, so a
   departed seat showed as "Finished #3 of 2".
3. Manage Data's "Delete guest" removed the guest's seats from finished
   games, leaving a gap in the placements (and no winner, if the guest won).
4. A player who claimed a guest after its games finished owned those seats
   but could read only their own, so those games looked like 1-player games
   on their side.

Read-only check before applying (counts, no personal data):

```sql
-- Seats with a guest entry id but no guest profile, by state.
select coalesce(game_locked, false) as finished,
       owner_user_id is not null as has_owner,
       coalesce(included_in_stats, false) as counted,
       count(*)
from public.session_scores
where guest_profile_id is null and guest_entry_id is not null
group by 1, 2, 3;

-- What session_scores' keys do on delete, guest_profile_id in particular.
select conname, pg_get_constraintdef(oid)
from pg_constraint
where conrelid = 'public.session_scores'::regclass and contype = 'f';
```

Finished rows with an owner or `counted = true` are what `20261210094612`
repairs.

Results, 2026-12-10 (69 seats, all finished; 7 guests; 26 games):

| Check | Result |
| --- | --- |
| Seats with a guest entry id but no guest profile | None. `20261210094612`'s repair has nothing to change; nobody's stats are off from finding 1 yet. |
| Keys on `session_scores` | `owner_user_id` and `scored_by_user_id` set null on profile delete, `session_id` cascades. **No key on `guest_profile_id`**: a deleted guest's other seats kept pointing at it. |
| Seats pointing at a deleted guest | One finished seat, still counted. `20261210094716` now detaches finished seats like that, the way its trigger handles future deletes. 19 seats point at a live guest. |
| Policies | `session_scores_delete_scored_by` and the read policy as the repo history leaves them; the host delete policies already carry the finished-game condition (`20261210075222`). |
| `guest_profiles` triggers | Only the two analytics refresh triggers; no name `20261210094716` uses exists. |

The repair updates fire the analytics refresh triggers, and production did
not have `20261210081048_global_input_shares_default_to_zero`, so a zero
share would have rolled a migration back whole. None did.

Applied 2026-12-10, in order, with the Supabase MCP `apply_migration` tool:

- Just before, every function and policy these replace matched the repo
  (function body checksums against a local replay), so the repo's earlier
  files restore them: `delete_account_data` from `20261210075548`,
  `reopen_finished_game` from `20261210075246`, the finish functions from
  `20261210075503`, `get_profile_dashboard` from `20261210075404`, and the
  two policies from their earlier definitions.
- Afterwards the six function bodies and both policies match the local
  replay's checksums. The trigger function runs as its owner and only the
  service role can call it directly; the security advisors list nothing
  new.
- The seat that pointed at a deleted guest is detached: it keeps its
  placement (first of two, still the recap's winner) and its names, has no
  owner or editor, and is out of stats. No seat points at a missing guest.
  `20261210094612`'s repair matched no rows.
- `can_access_game_session` belongs to `postgres`, which bypasses row
  security, so the new read policy cannot recurse into itself. A read as one
  signed-in player, in a transaction rolled back afterwards, returned 54
  seats across 19 games, and that player's Profile history had no rank
  above its table size.

Local check: twelve scenarios on this branch's migrations plus
`20261210075222`, all passing. Ten of them fail without the four files; the
two that pass either way check that own, added-player and claimed seats
still count. Separate checks apply `20261210094612` over seats already in
the bad shape, and `20261210094716` over a finished seat whose guest is gone,
and confirm only those seats change. The 63
earlier scenarios still pass. The probe suite another session wrote for
these findings changes in three places, each a probe that pinned the old
behaviour (a seat that keeps its owner, a finished seat the app could
delete, "of 2").

## Local check

The first ten migrations were run against a local Postgres (PGlite 0.6.3, which
is Postgres 19) on top of a stand-in for the core tables that no repo
migration creates (columns, keys and unique indexes copied from what
production reports), with Supabase's `anon`, `authenticated` and
`service_role` roles and `auth.uid()` from JWT claims. The whole migration
history replays except `20260422_make_duke_stats_global_from_session_scores`,
which fails because an earlier migration created those analytics objects as
tables (a known issue with the 8-digit versions).

63 scenarios then ran as the app's roles and all passed, covering:

- joining by code
- reading and writing seats
- the unique indexes
- finished-game locks and reopen
- "Delete My Involvement" followed by reopen and finish
- adding a player
- claim codes
- profile search
- email-shaped names
- account deletion
- a deleted host's finished games staying, with no creator

The run found one bug, now fixed in `20261210075548`: with both profile keys
set null, the `scored_by` default trigger refilled the editor from the owner
being deleted, so every profile delete failed. The first stand-in schema had
no key on `game_sessions.created_by`; the production checks showed it
cascades, and the scenarios now run with production's keys.

What it cannot show:

- the stand-in tables match production's columns and keys, but not its
  rows
- production runs Postgres 17.6
- PostgREST, realtime, the edge function runtime and the app itself were
  not part of the run

The production check results above compare the two.

## Landing the anonymous-player release (written 2026-12-26)

Players without an account join through Supabase anonymous sign-in. They get
the same `authenticated` role as everyone else, so the order below matters:
**anonymous sign-in goes on after every migration here, never before.**

Nothing in this section has been applied. It was tested by replay only
(`supabase/tests/`, PGlite, plus the concurrency tests on PostgreSQL 16):
`rollout-order.test.js` starts from what production has today, applies the
files in this order, and plays a full game with the released app's calls
after each one.

### What is waiting

| Order | File | Safe for the released app? |
| --- | --- | --- |
| 1 | `20261210120100_scope_session_rls_to_members` | Yes, from the 2026-12-10 update on. Builds older than that can no longer join by code. |
| 2 | `20261210120300_require_guest_claim_code` | Yes, from the 2026-12-10 update on. Older builds can no longer claim an unlinked guest. |
| 3 | `20261226100000_add_tableau_scan_usage` | Yes. Photo limits, needed before the `read-tableau` function runs. |
| 4 | `20261226110000_restrict_anonymous_users` | Yes. Stops with a message if 1 or 2 is missing. After five wrong passwords in an hour, Add Player refuses; a wrong password shows "Add player returned no payload" on old builds. |
| 5 | `20261226110100_seat_at_table_rpc_and_join_limits` | Yes. Joining a finished or full (five-seat) table is now refused. |
| 6 | `20261226110200_session_invites` | Yes. The app update calls it. |
| 7 | `20261226110300_purge_stale_anonymous_users` | Yes. |
| 8 | `20261226150000_open_guest_seat_by_link` | Yes. A guest's own QR code, needed before the app update that shows it. |
| 9 | `20261226140000_add_tsoukalos_duke` | Yes. The app update can pick this duke. |
| later | `supabase/migrations-later/retire_add_player_password.sql` | No: turns off adding by password in old builds. |

1 and 2 have older version numbers than migrations production already has.
That is harmless: they share no function or policy with the `20261212` files.
Other files dated `20261226` that are not listed here are independent of these.

### Steps

**On hold: the maker previews the app before any of this starts.** No push,
commit, database change or release until then.

1. On the EAS dashboard, check that nearly every device runs the 2026-12-10
   update or a newer build (step 4 of "Applying" above).
2. Rerun the read-only checks above. Also check that `auth.users` has no
   anonymous users yet: `select count(*) from auth.users where is_anonymous;`
3. From this branch, before merging, apply files 1 to 9 in order with the
   Supabase MCP `apply_migration` tool or the SQL editor. With the CLI, use
   `supabase db push --include-all`: without the flag it refuses 1 and 2,
   which sort before migrations already applied. Do 1 and 2 first and use the
   app for a few minutes before going on.
4. Read the versions production recorded (`list_migrations`). The MCP tool
   records the time of applying, so rename the local files to match; the CLI
   keeps the filenames. The SQL editor records nothing, so avoid it unless
   you add the history rows with `supabase migration repair`.
5. Push. The `migration-drift` check compares both ways, so it is red from
   the moment these files are in the repo until step 4 is pushed. It is a red
   check, not a lock: it stops nothing being applied. Merge when it is green.
   Merging also deploys the edge functions.
6. Publish the app update and the web build. The app needs file 6 for
   invitations; without it the inbox stays empty and Invite shows an error.
7. Last, turn on **Authentication > Sign In / Providers > Allow anonymous
   sign-ins**. Keep the address rate limit for anonymous sign-ins (30 an hour
   by default) in mind: a cafe or convention on one network can reach it, so
   raise it if you play somewhere like that. Turning on CAPTCHA (Turnstile)
   needs app work first; do not switch it on alone.
8. Turn on `pg_cron` (Database > Extensions) and run the `cron.schedule` call
   from file 7 once. If `pg_cron` was already on, file 7 scheduled it.

To back out, turn anonymous sign-in off. The migrations can stay.

### Retiring the password

`add_player_to_session_verified` compares someone's account password on
another person's phone. The app no longer calls it. When the EAS dashboard
shows that builds without invitations are gone, or after about a month,
apply `supabase/migrations-later/retire_add_player_password.sql` and move it
into `supabase/migrations/` under the version production records. It lives
outside that folder until then because the drift check would stay red.

### What an anonymous player can do

| | Anonymous player | Changed in file |
| --- | --- | --- |
| Own profile | Read, change the name (one line, 30 characters). No Player ID, no direct delete. | 4 |
| Tables | Read the ones they joined, and join by code. Cannot create one. | 1, 4 |
| Players and scores at their table | Read. Write their own seat only, never a guest seat. | 1, 4 |
| `guest_profiles`, `player_scores`, `solo_game_results`, `push_tokens` | Nothing. Guest names at the table come from the score rows. | 4 |
| Every analytics table | Nothing | 4 |
| Search, adding by password, claiming, claim codes, invitations | Refused | 4, 6 |
| Finish, reopen, delete a table, remove players | Refused, as for any player who is not the host | - |
| Live updates | The same rows they can read | - |

`supabase/tests/anonymous-access.test.js` lists every table and function a
signed-in user can reach. A new one fails that test until it is reviewed.

### Joining

- `seat_me_at_table(p_join_code, p_display_name)` names the player and seats
  them in one request, and is safe to repeat.
- Both join functions answer null for an unknown code, and raise `VSFIN`
  (finished), `VSFUL` (five seats taken) or `VSLIM` (too many wrong codes:
  10 in 10 minutes per user, 100 per network address). People already at the
  table always get in.
- `expected_player_count` is not a limit. The host may have guessed low.
- Someone who joins from two browsers holds two seats, and finishing waits
  for both. The host clears the spare with `remove_player_from_session`.

### Anonymous seats afterwards

- The game's history and recap keep the name they played with. Their games
  count in the duke totals and in everyone else's stats.
- Player leaderboards, "most wins" and "best average" leave them out, and
  profile search does not find them.
- Upgrading to an account keeps the user id, so the seats, scores and name
  stay. The app must refresh the session afterwards: the token says
  "anonymous" until then. The player joins the leaderboards at the next
  rebuild, at the latest when they choose a Player ID.
- Signing in to an account that already exists is a different user id. Those
  seats stay with the anonymous user; nothing merges them.
- `purge_stale_anonymous_users` removes anonymous users not seen for 30 days
  with no finished game. Those with one are kept, because removing them
  changes the duke totals; `purge_stale_anonymous_users(30, 365)` removes
  them too and keeps their name in the table's history.

### Still open

- `guest_profiles` stays readable by every registered account, including the
  `contact_email` and `notes` columns. The app never writes either. If
  `select count(*) from guest_profiles where contact_email is not null or
  notes is not null` is above 0, clear them; `lib/profile.ts` still selects
  `contact_email`, so change that before revoking the column.
- `player_scores` (an old table no screen uses) is readable by every
  registered account.
- A join code works until the game finishes, so anyone holding it can sit
  down at a table with a free seat. A removed player can come back with it.
- Two players can use the same name. An anonymous player can call themselves
  what the host is called.
- Scores are still reported by each player's own phone.

## Deferred: server-side score totals

The lock guard part of "score_total comes from the client" is in
`20261210075246`: a finished game's totals, placements and winner can no
longer be changed through the API. Recomputing `score_total` on the server
is not in this batch. It needs a SQL copy of `calculateTotalScore`, and that
is only safe after a parity test between `data/cards.ts` and
`private.duke_score_rules`, which have drifted before. A wrong recompute
trigger would rewrite every saved total, and this branch's SQL has only run
against a local copy so far. It would also not stop a crafted request,
since the inputs come from the client too.

## Not covered here

- `add_player_to_session_verified` compares a password on the server. Its
  attempt limit and its replacement are in `20261226110000` and
  `20261226110200`.
- Scores stay self-reported: each player writes their own row, and can
  still set `game_locked` or `included_in_stats` on their own unlocked row
  with a direct update.
- `guest_profiles` stays readable by every signed-in account.
- Analytics tables copy display names. Names changed by `20261210075614`
  show there after the next rebuild, which runs on the next finish, reopen
  or claim.
- The leave flows leave the guest seats a player entered where they are,
  attributed to that player, as before.
- A profile deleted outside the app (for example from the Supabase
  dashboard) skips `delete_account_data`, so that user's unfinished games
  stay with no creator: nobody can finish or delete them, and the other
  players can only leave them. Delete accounts through the app, or call
  `delete_account_data` first.
- Production lacks two `session_scores` delete policies that the repo
  history creates (`20260422235500`, `20260429091500`). They let the host
  delete any guest row in their game, and an added player's row that someone
  other than that player entered. Without them a host can delete only rows
  they entered themselves (`scored_by_user_id`). Both migrations predate the
  drift check's cutoff, which is why CI never flagged it.

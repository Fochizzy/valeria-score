# Database hardening, December 2026

Six migrations that tighten who can read and write sessions and scores, plus
the app changes they need. Nothing here has been applied to production yet.

## The migrations

| File | What it changes | Breaks older app builds? |
| --- | --- | --- |
| `20261210120000_add_session_access_helper_and_join_rpc.sql` | Adds `can_access_game_session(session_id)` (creator, seated player, or score-row owner/editor) and `join_session_by_code(code)`, which looks a code up and seats the caller in one step. Additive. | No |
| `20261210120100_scope_session_rls_to_members.sql` | Replaces every policy on `game_sessions` and `session_players`. Reads are limited to people at the table; only the creator can insert their own `session_players` row (everyone else joins through the RPC); no updates. Turns RLS on for both tables and adds a unique index on `join_code`. | **Yes**: older builds look join codes up directly and can no longer join. |
| `20261210120200_guard_session_score_writes.sql` | New `session_scores` insert policy (own seat or a guest seat you enter, in a session you belong to, unlocked). Unique indexes for one row per player seat and per guest entry. A write guard trigger: no inserts into finished games, locked rows stay locked unless `reopen_finished_game` unlocks them, rows cannot move between games or be re-pointed at another player. `reopen_finished_game` now sets the flag the guard checks. | No. Late saves now fail with "This game is finished" instead of reopening the game. |
| `20261210120300_require_guest_claim_code.sql` | Claiming a guest now needs a one-time code from the guest's host (new `issue_guest_claim_code`, 7-day expiry, only a hash stored in `private.guest_claim_codes`). Guests already linked to the caller need no code. Drops the older `claim_guest_profile(p_display_name, p_public_player_id)` overload, which no migration had removed. | **Yes**: older builds cannot send a code, so their guest claims fail with a "ask the host for a claim code" message. |
| `20261210120400_add_player_checks_membership_first.sql` | `add_player_to_session_verified` checks that the caller is at the table before it compares the password, and gives one message for a wrong password, a missing session or a session the caller is not in. Refuses to add players to a finished game. | No |
| `20261210120500_profile_dashboard_guest_avg_score.sql` | `get_profile_dashboard` returns `avgScore` for each shared guest profile (null when the guest has no finished games). | No |

`20261210120100` needs `20261210120000` applied first. The others are
independent of each other.

## App changes in the same branch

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

## Read-only checks to run in production first

Run these in the SQL editor before applying anything. None of them writes.

```sql
-- 1. Every policy on the affected tables. 20261210120100 drops all of them
--    on game_sessions and session_players, so look for any you want to keep.
--    20261210120200 stops if session_scores has a permissive FOR ALL policy.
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

-- 5. Guest rows with no guest_entry_id. Account deletion clears
--    guest_profile_id on locked guest rows; on these rows that would leave a
--    second seat for the host, which the new seat index refuses.
select count(*) from public.session_scores
where guest_profile_id is not null and guest_entry_id is null;
```

## Applying

The CI `migration-drift` job fails on `main` (and on same-repo pull requests)
while any of these files is in the repo but not in production, and local
filenames must carry the version production records.

1. Run the checks above and resolve anything they turn up.
2. Apply the additive migrations: `20261210120000`, `20261210120200`,
   `20261210120400`, `20261210120500`.
3. Ship the app changes (`eas update --channel production`; they are
   JavaScript only) and give devices time to pick the update up.
4. Apply `20261210120100` and `20261210120300`.
5. If a migration was applied with the Supabase MCP `apply_migration` tool,
   read the versions production recorded (`list_migrations`) and rename the
   local files to match before pushing.

After step 4, check in the app: join a table by code and by QR link, open
the Game Hub and Compare, save a score twice quickly on a first save, have
the host finish while another device saves, reopen a finished game, add a
registered player with their password, make a guest claim code and redeem
it on a new account.

## Not covered here

- `add_player_to_session_verified` still compares a password on the server
  with no attempt limit. Any user can create a table, which makes them its
  creator, so reordering the checks does not stop repeated guesses by itself.
  An attempt limit (or replacing the password with consent on the other
  player's device) is still needed.
- Scores stay self-reported: each player writes their own row, and can
  still set `game_locked` or `included_in_stats` on their own unlocked row
  with a direct update.
- Joining does not refuse finished or full tables (same as before).
- `guest_profiles` stays readable by every signed-in account.

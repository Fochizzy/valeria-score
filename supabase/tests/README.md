# Database tests (PGlite)

These tests run the SQL in `supabase/migrations` for real, on
[PGlite](https://pglite.dev): Postgres compiled to WebAssembly and running
inside the Node process. The `lib/*-migration.test.js` tests only read the
SQL as text; these execute it as the app's roles do.

```
npm run test:db
```

No Docker, Supabase project, network database or secrets are needed. Each
test file builds a fresh in-memory database, so nothing persists between
runs. A full run takes a few seconds.

## Files

- `stand-in-base-schema.sql`: the core tables (`profiles`, `game_sessions`,
  `session_players`, `session_scores`, `guest_profiles`, `player_scores`) and
  functions that predate the migration history, plus minimal Supabase
  pieces (`anon`/`authenticated`/`service_role`, `auth.users`, `auth.uid()`).
  **It is a stand-in, not production.** Its columns, foreign keys and unique
  indexes were copied by hand from a read-only report of production on
  2026-12-10; its policies and function bodies are reconstructed. It holds
  no production data. See the header of the file for details.
- `harness.mjs`: opens the database, replays the migrations in filename
  order (each in its own transaction), and runs queries as a signed-in user,
  `service_role` or the owner.
- `migrations.test.mjs`: every migration must apply. The only allowed
  failure is listed in `KNOWN_FAILURES` in `harness.mjs`, together with the
  error it must raise:
  `20260422_make_duke_stats_global_from_session_scores.sql` sorts after
  `20260422130500`, which already created `duke_global_stats` as a table, so
  its `create or replace view` fails. If that file ever starts applying, the
  test fails too, so the list stays accurate.
- `scenarios.test.mjs`: role-based scenarios for the 2026-12-10 session,
  score, claim-code, account-deletion and profile-search migrations, and the
  host seat delete policies. The sections share one database and build on
  each other, so they run in file order.
- `fresh-database.test.mjs`: behaviour on a database with no scoring
  history yet (each test opens its own), such as finishing a first game
  whose inputs score no points.

## What it cannot show

- Production's real rows, and anything about its schema that the stand-in
  does not copy (policies, triggers and functions created outside the
  migrations).
- Version differences: PGlite 0.6.x is Postgres 19, production runs an older
  Postgres.
- PostgREST, realtime, edge functions and the app itself.

## Adding a scenario

Add a `t.test(...)` inside the matching section of `scenarios.test.mjs`, or
a new top-level `test(...)` at the end. Use `rows(user, sql, params)` to
query as a user (`H`, `P`, `Q`, `X`, `R`, `'service'` or `'owner'`) and
`expectError(promise, /pattern/)` for statements that must be refused.

If a new migration needs a table or function that no migration creates, add
it to `stand-in-base-schema.sql` and say where its shape came from.

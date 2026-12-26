# Game night test against a real local backend

`scripts/e2e/table-journey.mjs` drives the exported web app through a game with
one registered host and three signed-out phones. The backend is local but real:
the Supabase Postgres, Auth, PostgREST and Realtime images, with every file in
`supabase/migrations/` applied. Production is never contacted: the browser can
resolve no host except this machine, and a run fails if the app tries.

## Run it

Needs Docker, Node 22.18 or later, and Playwright with Chromium. The first run
downloads four images from Docker Hub.

```bash
node scripts/e2e/table-journey.mjs                  # all parts, side by side
node scripts/e2e/table-journey.mjs --part=join      # time from scan to seat
node scripts/e2e/table-journey.mjs --part=score     # four players score, host finishes
node scripts/e2e/table-journey.mjs --part=offline   # signal lost around Save
node scripts/e2e/table-journey.mjs --part=scan      # card photos, canned readings
node scripts/e2e/local-stack/stack.mjs down         # remove the containers
```

| Option | Meaning |
| --- | --- |
| `--runs=20` | Joins to measure |
| `--network=4mbps` | 4 Mbps with 100 ms delay; `1.6mbps` with 150 ms; `none` |
| `--cpu=4` | Slow the processor down this many times |
| `--at-once=2` | Phones joining at the same time |
| `--reading-ms=4000` | How long the stub takes to read a photo |
| `--build=stale-ok` | Use the last web build when the source does not build |
| `--stack=name` | A separate database, so runs do not share one |
| `--shots=dir`, `--json=file` | Where pictures and results go |

Files go to `$VALERIA_E2E_DIR`, or `valeria-e2e` in the system's temporary
folder. A failed step leaves a picture in `shots/<part>/`.

To use the app by hand on the same backend:

```bash
node scripts/e2e/local-stack/stack.mjs serve --port=8090
node scripts/e2e/local-stack/stack.mjs status
node scripts/e2e/local-stack/stack.mjs reset        # empty database
```

New migrations are picked up on the next run. A changed one rebuilds the
database, which breaks other runs on the same stack; use `--stack` then. The
web app is exported again only when its source has changed.

## What it does not prove

- The phones are Chromium windows with a phone's size and touch. Safari is not
  tested, nor a real camera, keyboard or QR scan.
- The network limits do not slow down DNS, TLS or live updates. The clock
  starts when the page opens, not when the camera sees the code.
- `read-tableau` is a stub in `table-journey.mjs`. It says nothing about how
  well photos are read, or about that function's limits and errors.
- `local-stack/gateway.mjs` stands in for Supabase's gateway. Its rate limits,
  such as the one on anonymous sign-ins per network, are not there.
- The oldest tables come from `supabase/tests/stand-in-base-schema.sql`, because
  no migration creates them. Production may differ there.

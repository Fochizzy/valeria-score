# Release setup

Runbook for the services the app integrates with. Everything below is wired
in code and safe to ignore until you want the feature live.

## Crash reporting (Sentry) — needs a DSN

Code is fully wired (`lib/monitoring.ts`); it is a no-op until a DSN exists.

1. Create a project at sentry.io (platform: React Native).
2. Put the DSN in `.env` **and** in the EAS `production` environment:

   ```
   EXPO_PUBLIC_SENTRY_DSN=https://...@...ingest.sentry.io/...
   ```

3. Rebuild. Errors are disabled in dev builds and tagged with the signed-in
   user id in production.

Optional (readable native stack traces): set `SENTRY_AUTH_TOKEN`,
`SENTRY_ORG`, `SENTRY_PROJECT` as EAS secrets so sourcemaps upload during
builds, and remove `SENTRY_DISABLE_AUTO_UPLOAD` from the `env` blocks in
`eas.json` (it is there so builds never fail while those secrets are absent).

## Push notifications — needs Firebase (FCM)

Everything is wired: token registration (`lib/notifications.ts`), the
`push_tokens` table (migration `20260816090000`), the `notify-game-finished`
edge function, and the finish-game triggers. Android pushes deliver only
after FCM credentials exist:

1. Create a Firebase project, add an Android app with package
   `com.fochizzy87.valeriascore`, and download `google-services.json` into
   the repo root (safe to commit; contains no secrets).
2. Point the app config at it — in `app.json` under `"android"`:
   `"googleServicesFile": "./google-services.json"`. EAS builds prebuild the
   native project from app.json, so this is all they need.
3. In Firebase console → Project settings → Service accounts, generate a
   **service account key**, then upload it:
   `eas credentials -p android` → FCM V1 service account.
4. Rebuild. Until then, token registration fails silently and nothing else
   is affected.

## Play Store autopublish — needs a service account JSON

`eas.json` already has the submit profiles and `package.json` the scripts. The
one missing piece is a Google Play service account key, which only you can
create — it is a private credential tied to your Google account.

1. **Google Cloud Console → IAM & Admin → Service Accounts** (use any project;
   create one if you have none). **Create service account**, name it something
   like `play-publisher`, **Create and continue**, then **Done**. No project
   roles are needed — Play Console grants the permissions, not IAM.
2. On the new account's row: **⋮ → Manage keys → Add key → Create new key →
   JSON → Create**. The file downloads immediately and is the only copy Google
   will ever give you. Save it as `play-service-account.json` in the repo root
   (gitignored, and excluded from EAS uploads).
3. **Enable the Google Play Android Developer API** for that same Cloud
   project: <https://console.cloud.google.com/apis/library/androidpublisher.googleapis.com>
   → **Enable**. Skipping this is the most common failure.
4. **Play Console → Users and permissions → Invite new user**. Paste the
   service account's email (`…@….iam.gserviceaccount.com`), and under **App
   permissions** add **Valeria Score** with *View app information*, *Edit and
   delete draft apps*, *Release to production, exclude devices, and use Play
   App Signing*, *Release apps to testing tracks*, *Manage testing tracks and
   edit tester lists*, and *Manage store presence*. **Invite user**.

Then confirm it actually works before spending a build on it:

```
npm run check:play-creds
```

That signs a JWT with the key, exchanges it for a token, and opens/discards a
throwaway Play edit — so a pass means the key, the API, and the Play Console
permissions are all genuinely in place. Each failure mode maps back to the
numbered step above. Add `-- --offline` to check only the file's shape.

Publishing:

```
npm run publish:android              # build + submit to the internal track
npm run publish:android:closed       # build + submit to the "Test 2.0" closed test, where testers get updates
npm run submit:android               # submit the latest existing build (no rebuild)
npm run publish:android:production   # despite its name, also submits to "Test 2.0" — see below
```

Three caveats:

- **The production track is not open to this app yet.** As of the Play Console
  state on 2026-08-16, production is inactive until a qualifying closed test is
  done and Google approves access. The `production` submit profile in `eas.json`
  therefore points at "Test 2.0". After approval, release with
  `eas submit -p android --profile public-release --latest`. The whole path is
  in `docs/store-launch.md`.
- **The first release on any track has to be manual.** Google's API cannot
  create a listing that has never had an AAB uploaded through the Play Console
  UI. Not a problem here — the app is already published to test tracks — but
  it applies to any new app.
- **Signing keys live with EAS.** No build profile sets `credentialsSource`, so
  EAS uses the keystore stored on its servers. The upload key must be the one
  Google already knows for this app: check with `eas credentials -p android`
  before the first build. To publish from GitHub Actions, store `EXPO_TOKEN`
  plus the key JSON as repository secrets.

## OTA updates (EAS Update)

The runtime version follows `version` in `app.json` (now 1.3.0). An update only
reaches installed apps with the same version. Installs from before 1.3.0 use
runtime `1.0.0` and need the new store build; they get no more updates.

```
eas update --channel production --environment production --clear-cache --message "fix: <what changed>"
```

For the art-free build, the switch must be set here too, or the update would
bring the publisher's art back:

```
EXPO_PUBLIC_CARD_ART=off eas update --channel production-artfree --environment production --clear-cache --message "fix: <what changed>"
```

Rules of thumb:

- JS, TS, or picture changes only: publish an update.
- Anything native changed (new native module, SDK upgrade, permissions, icon):
  raise `version` in `app.json`, then ship a full store build.
- Always clear the cache. Metro keeps `EXPO_PUBLIC_` values from earlier builds,
  so a stale cache can ship a test server's address.

## Scaling note: analytics refresh

Every `session_scores` write fires a statement-level trigger that runs
`private.rebuild_public_analytics()`. This is fine at the current data size,
but it is the first thing to revisit as tables grow: the standard evolution
is to drop the triggers and refresh on a schedule instead (pg_cron every
minute or so), trading a little stat freshness for write throughput. No
action needed until score writes feel slow.

## History CSV export

`Manage Data → Completed Games → Export CSV` shares a spreadsheet with one
row per seat per finished game plus solo runs. No setup required.

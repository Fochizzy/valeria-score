# Hosting the web app

Once the web app has a public address, the table QR code opens in any phone's
browser: scan, type a first name, and play. No app and no account. Until then
the QR code holds the old `valeriascore://` link, which only the installed app
opens.

**Steps 1 and 3 were done on 2026-12-26: the web app is at
https://valeria-score.expo.app.** Step 2 (sign-in settings) and step 5 (links
that open the installed app) are left. `play.example.com` below stands for that
address.

## What you need

| Value | Where it comes from | Where it goes |
| --- | --- | --- |
| Web address | The `*.expo.app` name you pick in step 3, or your own domain | `EXPO_PUBLIC_WEB_ORIGIN` |
| Supabase URL and publishable key | Supabase > Project Settings > API | Already in your `.env` |
| Apple team ID (10 characters) | developer.apple.com > Membership | `public/.well-known/apple-app-site-association`, in place of `APPLE_TEAM_ID` |
| Play signing SHA-256 | Play Console > App integrity > App signing key certificate | `public/.well-known/assetlinks.json`, in place of `PLAY_APP_SIGNING_SHA256` |

The last two only make the link open the installed app. Browser joining works
without them.

## 1. Lock down the database first

Someone who joins without an account is a real Supabase user, so the rules for
signed-in people apply to them. **Do not turn on anonymous sign-ins until
migration `20261226103916_scope_session_rls_to_members` and the anonymous-player
migrations after it are live.** Without them a guest could read and change other
tables' games. They have been live since 2026-12-26. The order and the commands are in
[database-hardening-2026-12.md](database-hardening-2026-12.md), under "Landing
the anonymous-player release".

## 2. Supabase settings

1. Authentication > URL Configuration: add `https://play.example.com/**` to the
   redirect URLs. Keep the `valeriascore://` ones.
2. After step 1, and as the last step before you share the address:
   Authentication > Sign In / Providers > Allow anonymous sign-ins.
3. Authentication > Rate Limits: anonymous sign-ins default to 30 an hour for
   each network. That is enough for a home table. Raise it for a cafe or a
   convention, where everyone shares one network.

While anonymous sign-ins are off, a signed-out player who scans the code sees
"Log In To Join" and goes on to the table after logging in.

## 3. Build and upload: EAS Hosting

You already have the Expo account this needs. Run these in the repo folder:

```sh
npm ci
export EXPO_PUBLIC_WEB_ORIGIN=https://play.example.com
export EXPO_WEB_OUTPUT=server
npx eas-cli@latest env:exec production "npx expo export --platform web --clear"
node web/prepare-static.js dist
npx expo serve                      # look at it on http://localhost:8081
npx eas-cli@latest deploy           # a private-looking preview address
npx eas-cli@latest deploy --prod    # the public address
```

- The name `valeria-score` was set on the first deployment. The address is
  compiled into the QR code, so set `EXPO_PUBLIC_WEB_ORIGIN` for every build.
- `env:exec production` builds with the live Supabase settings from EAS.
- `EXPO_WEB_OUTPUT=server` makes the output EAS Hosting needs to answer
  `/join/<any code>`. No server code of ours runs there.
- Keep `--clear`. Without it a build can reuse an older address or Supabase key.
- Run `prepare-static.js` before every deploy. EAS Hosting answers 404 for file
  names with brackets or spaces, so it renames them; without it, joining hangs.
- `prepare-static.js` stops if the address is missing from the build, and lists
  the app-link values that are still placeholders. It leaves out the privacy and
  support pages until their details are filled in.

## 3b. Or another host (Netlify, Cloudflare Pages)

```sh
npm ci
export EXPO_PUBLIC_WEB_ORIGIN=https://play.example.com
unset EXPO_WEB_OUTPUT
npx expo export --platform web --clear
node web/prepare-static.js dist
```

Then upload the `dist` folder. `public/_redirects` sends `/join/<code>` to the
join page and `public/_headers` sets caching; both hosts read these files. On
any other host, serve `/join-table/index.html` for `/join/*` with status 200
and without changing the address.

## 4. Check it

1. Open `https://play.example.com/join/ABC123`. It should show the first-name
   form, not a "not found" page.
2. Open `https://play.example.com/.well-known/apple-app-site-association` and
   `.../assetlinks.json`. Both should show JSON.
3. Start a table, then scan its code with a phone that is logged out.

## 5. Let the installed app open the links

Needs the Apple team ID and the Play SHA-256 filled in and uploaded (step 3).

1. Set `EXPO_PUBLIC_WEB_ORIGIN` for the EAS build environments, so
   `app.config.js` adds the address to the app:
   `npx eas-cli@latest env:create --name EXPO_PUBLIC_WEB_ORIGIN --value https://play.example.com --environment production --visibility plaintext`
   (repeat for `preview`).
2. Make new store builds. An over-the-air update cannot add link handling. It
   does change the QR code, once the update is made with the variable set.

Phones without the new build keep opening the browser, which works too.

## Turning it off

Turn off anonymous sign-ins in Supabase. Guests already at a table keep their
seat; new ones are asked to log in.

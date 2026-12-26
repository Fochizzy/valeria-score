# Release 1.3.0: joining by link and guest codes

Prepared December 26, 2026. **Steps 1 to 4 are
done. Build 55 (commit `3a03a5b`) went to "Test 2.0" the same day. Left: step 5 on
real phones, and the Play signing SHA-256 in step 6.** Each step that changes something live needs the maker's go-ahead. Details are in
[database-hardening-2026-12.md](database-hardening-2026-12.md) (database) and
[web-hosting.md](web-hosting.md) (web address).

## What is in it

- Joining at `/join/CODE` in any browser, without an account.
- A QR code for one guest (`/join/CODE?guest=ID`). The score goes to that guest.
- Invitations in place of typing another player's password.
- Tsoukalos the Conspirator, and smaller pictures.

Photo scoring is in the code but switched off. It shows only in builds made
with `EXPO_PUBLIC_PHOTO_SCORING=on`, and without it the Android build does not
ask for the camera. Turning it on later needs a new store build.

## Order

1. **Database.** Done December 26, 2026: all nine changes in the table in
   database-hardening-2026-12.md are live.
2. **Code.** Done December 26, 2026: main has 1.3.0. Updating main also deploys the server functions.
   `read-tableau` is one of them; without its Anthropic key it reads nothing.
3. **Web address.** Done December 26, 2026: https://valeria-score.expo.app.
   Build and deploy again after changes, as in web-hosting.md, step 3.
4. **Sign-in setting.** Done December 26, 2026 (the redirect URL can only be
   seen in the dashboard). In Supabase, add the address to the redirect URLs, then
   allow anonymous sign-ins. Never do this before step 1.
5. **Try it.** Scan a table code and a guest code with a real iPhone and a real
   Android phone, signed out.
6. **App.** Set `EXPO_PUBLIC_WEB_ORIGIN` in the EAS `production` environment and
   put the Google Play signing SHA-256 in `public/.well-known/assetlinks.json`
   (deploy the web app again), so links open the installed app. Then
   `npm run publish:android:closed` builds 1.3.0 and sends it to "Test 2.0".

The iPhone app and a public Android release are separate; see
[store-launch.md](store-launch.md). iPhones can join in the browser meanwhile.

## Backing out

Turn off anonymous sign-ins. New players without an account are then asked to
log in, and the tables carry on. The database changes can stay.

# Store launch

The shortest path to both stores. Nothing here has been built, uploaded, or submitted yet.
Requirements were checked on December 26, 2026. Items marked (confirm) could not be read
from the official page, only from search results.

## 1. Before either store

1. **Look at the app first.** Do not go on until you are happy with the preview.
2. **Choose the build.**
   - *With the game's art*: send `store/publisher-permission-letter.md` and wait for a yes in writing.
   - *Without it*: the art-free version is called Duke Scoring and has its own tiles, icons, and logo.
     It needs no answer, but see "What could be rejected" below.

   They are two versions of one app with the same app ID, so publish one, not both.
3. **Host the web app** so that `/privacy.html` and `/support.html` open in a browser. Both stores ask for these addresses.
4. **Deploy the server parts** from this branch: database migrations, the `read-tableau` function, and its
   Anthropic key (`docs/photo-scoring.md`). Turn on `pg_cron`; the privacy page promises that unused guest profiles are removed.
5. **Create the demo account** in the app, confirm its email, and finish two or three games with it.
6. **Take one photo** of finished cards on a table. Save it as `public/review-sample.jpg`, so reviewers without the game can test the photo feature.
7. **Fill in your details once:**

   ```
   mkdir -p store/filled
   cp store/details.example.json store/filled/details.json
   # edit store/filled/details.json
   npm run store:fill
   npm run check:release -- --export        # add --art-free for Duke Scoring
   ```

   To change the wording later, edit `store/` and `store/web/`, then run `npm run store:fill` again.
   Finished texts land in `store/filled/`, which git ignores. Use a support address you are happy to make public. Host the web app again afterward.

Set the app's `EXPO_PUBLIC_` values in the EAS `production` environment as well, including `EXPO_PUBLIC_WEB_ORIGIN`
(the web address, so that installed apps open scanned codes). Check them with `eas env:list --environment production`.

## 2. App Store

1. **Join the [Apple Developer Program](https://developer.apple.com/programs/enroll/)** (99 USD a year). Identity checks can take days, so do this first.
2. In App Store Connect, open **Business** and declare your trader status for the EU. Without it the app cannot be sold or offered there.
3. Build and upload:

   ```
   npm run publish:ios
   ```

   The first run asks you to sign in to Apple and creates the certificate, the app ID, and the App Store Connect entry. Say yes to push notifications.
   Art-free: `npm run publish:ios:artfree`.
4. Put the Apple team ID into `public/.well-known/apple-app-site-association` and host the web app again, so that scanned codes open the installed app.
5. **Try the build on your iPhone with TestFlight.** Check joining by code, one photo, one notification, and account deletion.
6. Send the listing: `npm run store:metadata` (art-free: `npm run store:metadata:artfree`).
7. In App Store Connect, do what the command cannot:
   - upload `store/screenshots/iphone-6.9/` (art-free: `iphone-6.9-artfree/`)
   - set the price to Free and choose countries
   - fill in **App Privacy** from `store/privacy-answers.md`
   - check the **age rating** against `store/content-rating.md`; it has questions the command does not cover
   - attach the publisher's permission, if you use the art
8. Choose the build and press **Submit for Review**. Release is set to manual, so you decide when it goes live.

## 3. Google Play

The app already exists in Play Console, with production closed until a qualifying closed test is done.

1. **Check who the rule applies to.** Personal accounts created after November 13, 2023 need at least 12 testers who stay opted in for 14 days in a row (confirm on the **Dashboard**, which shows your count).
2. Upload to the closed test:

   ```
   npm run publish:android:closed
   ```

   Art-free: `npm run publish:android:closed:artfree`. This needs the Play key described in `docs/release-setup.md`.
3. **Get 12 or more testers.** Ask for 15 to 20, since the 14 days need 12 people at all times. Send this:

   > I made a free score keeper for Valeria: Card Kingdoms, and Google needs 12 people to test it for two weeks. Join with this link on your Android phone: [opt-in link]. Install it, score a game or try a pretend one, tell me what was confusing, and please keep it installed until [date].
4. While the 14 days run, fill in the forms:
   - **Store listing** uses the copy in `store/filled/google/` and the icon in `store/play-icon.png`. Use the captioned PNGs in `store/screenshots/android-phone/`, `android-tablet-7/` and `android-tablet-10/` in numerical order, plus `store/screenshots/feature-graphic.png`. The screenshot script generates raw captures and replaces the phone images and feature graphic, so run it in a separate working copy. For the art-free listing use `google-artfree/` and only the files and folders ending in `-artfree`.
   - **Data safety**: `store/privacy-answers.md`
   - **Content rating** and **target audience**: `store/content-rating.md`
   - **App access**: the demo account and the steps in `store/filled/apple/store.config.json`, under `notes`
   - **Ads**: no. **Account deletion address**: `https://<your address>/support.html#delete-account`
5. Copy the **app signing** SHA-256 (under **App integrity**) into `public/.well-known/assetlinks.json` and host the web app again.
6. Press **Apply for production** and answer from section 4. Google says this usually takes 7 days or less (confirm).
7. Once approved, submit the tested build to everyone:

   ```
   eas submit -p android --profile public-release --latest
   ```

   Despite its name, `npm run publish:android:production` goes to the closed track "Test 2.0".

## 4. Google's production access questions

The exact wording may differ (confirm). Square brackets are facts only you have. Replace each one with what really happened; do not submit a guess.

**How did you recruit testers?** From my own board game group and [other places]. All of them play or know the game. [Number] people joined.

**How did testers use the app, and was it like normal use?** They scored [number] real games. They created tables, joined by code, entered their counts, and [used / did not use] photo scoring. Normal use is the same: a few minutes at the end of a game.

**What feedback did you get, and how did you collect it?** By [group chat / email / in person]. The main points were [point], [point], and [point].

**Who is the app for?** Adults and teenagers who own Valeria: Card Kingdoms and want to add up the final score faster.

**What does it offer?** Each player scores on their own phone, the app applies the chosen duke's rule, and a photo can fill in the counts. It keeps a history of games.

**How many installs do you expect in the first year?** [Your estimate]. It serves the players of one board game, so expect a small number.

**What did you change after the test?** [Changes and versions].

**How do you know it is ready?** [Number] games were scored with no wrong totals reported, [crash figure from Play Console], and every duke's rule was checked against the cards.

## 5. What could be rejected

| Risk | Rule | What reduces it |
|---|---|---|
| The publisher's art or logo without permission | Apple 5.2.1; Google's intellectual property policy | Written permission, or the art-free build |
| "Valeria" in the app's name | Apple 4.1(c) | Name it in the letter, or use Duke Scoring |
| The art-free build still shows "Valeria" in a few places inside the app | Same rules | Lower risk, since the game is named only as what is being scored. Change the texts if a reviewer objects |
| Reviewer cannot get past sign-in | Apple 2.1 | Demo account, sample photo, and review notes |
| Photos sent to an AI company | Apple 5.1.2(i) | The app asks before the first photo and names Anthropic |

## 6. Updates after launch

- Only JavaScript or pictures changed: publish an update over the air (`docs/release-setup.md`). No review is needed.
- Anything native changed: raise `version` in `app.json` and in both files in `store/apple/`, rewrite the release notes, build, and submit.

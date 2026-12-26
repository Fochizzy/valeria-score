# Two Chairs

The website for a 24-game, two-player campaign of Valeria: Card Kingdoms. Players sign in with their Valeria Score accounts, and the campaign is saved to both of them.

- `site/` is the website. Rules are in `engine.js`, the story in `story.js`, expansions and the table in `table.js`, screens in `app.js`. There is no build step.
- `site/auth.js` signs in with Supabase, the same login Valeria Score uses. Passwords go straight there and are never stored.
- Campaigns live in Valeria Score's Supabase project, in `two_chairs_campaigns`. The site only reaches it through the `two_chairs_*` functions in `supabase/migrations/*_two_chairs_campaigns.sql`, which let in the two players and nobody else.
- `site/store.js` and `site/merge.js` keep a copy on the phone, catch up after losing the connection, and join up changes made on two phones at once.

It's online at https://two-chairs.expo.app, on Expo's hosting. `npm run deploy` builds it and puts the new version up.

```bash
npm install
npm run build
npm test
npm run e2e
node e2e/campaign.mjs phone
```

`npm test` and the `e2e` scripts need Postgres installed. They run the built site and the real database functions on your machine with a pretend login, and never touch the live ones.

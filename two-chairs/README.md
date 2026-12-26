# Two Chairs

The website for a 24-game, two-player campaign of Valeria: Card Kingdoms. Players sign in with their Valeria Score accounts, and the campaign is saved to both of them.

- `site/` is the website. Rules are in `engine.js`, the story in `story.js`, expansions and the table in `table.js`, screens in `app.js`. There is no build step.
- `site/auth.js` signs in with Supabase, the same login Valeria Score uses. Passwords go straight there and are never stored.
- `src/worker.js` is the API on Cloudflare Workers. It checks every request against that login, then reads or saves campaigns in a D1 database (`schema.sql`). Nothing is written to Valeria Score's own database.
- `site/store.js` and `site/merge.js` keep a copy on the phone, catch up after losing the connection, and join up changes made on two phones at once.

```bash
npm install
npm test
npm run e2e
node e2e/campaign.mjs phone
```

The `e2e` scripts run the real site and API on your machine with a pretend login. To put it online the first time, run `npx wrangler d1 create two-chairs`, put its id in `wrangler.jsonc`, run `npx wrangler d1 execute DB --remote --file schema.sql`, then `npm run deploy`.

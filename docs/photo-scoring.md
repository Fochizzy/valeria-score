# Photo scoring

A player photographs their cards at the end of the game. The app fills in the score and asks about everything it is not sure of.

**Accuracy has not been measured.** There was no API key and there were no photos of real tables when this was built. What has been tested is the code around the model. The goal of 98% stays open until the script below has run on the sealed photos.

## How it works

1. The app turns each photo upright, scales it down (`targetPhotoSize`) and calls `readTableau` in `lib/scan/client.ts`.
2. The edge function `read-tableau` checks the caller, claims the photos against the limits, and sends each photo to Claude by itself, twice at the same time.
3. `_shared/tableau/validate.ts` checks the output. A malformed part becomes a doubt. `reconcile.ts` compares the two looks, and any difference becomes a doubt.
4. `lib/scan` looks the names up in the card catalog, adds up the photos and returns the inputs, the state of every field and the open checks for the chosen duke.

What becomes a check:

- anything the model marks as unsure, or that differs between the two looks, if it can change this duke's score
- four or more citizens in a very short fan (strips under 9% of a card), even when both looks agree (`lib/scan/thin-fans.ts`)
- a photo that disagrees with the catalog, or a hidden value that only one catalog source gives
- the same card name in two photos
- no monsters, no domains or no citizens in any photo
- starting Peasants and Knights, when the duke scores citizens (the rulebook does not settle it)
- tokens that are in no photo. They are "missing", never 0.

The duke in the photo is only a suggestion. The player confirms it.

## Setup

Nothing here is live until these are done, in this order:

1. Apply `supabase/migrations/20261226104107_add_tableau_scan_usage.sql`. Done 2026-12-26.
2. Set the secret `ANTHROPIC_API_KEY`: `supabase secrets set ANTHROPIC_API_KEY=...`. Set a monthly spend limit in the Claude Console as well.
3. Deploy. CI deploys all functions when a change under `supabase/functions` is merged to `main`.

Without the key or the migration, the function answers `not_configured` and the app offers manual entry.

| Secret | Default | Meaning |
| --- | --- | --- |
| `READ_TABLEAU_MODEL` | `claude-opus-5-6` | model |
| `READ_TABLEAU_SECOND_MODEL` | same model | model for the second look |
| `READ_TABLEAU_EFFORT` | `medium` | `low` is faster and cheaper |
| `READ_TABLEAU_PASSES` | `2` | `1` halves the cost |
| `READ_TABLEAU_TIMEOUT_MS` | `50000` | time for all photos of one request |
| `READ_TABLEAU_USER_LIMIT` | `24` | photos per player in 24 hours |
| `READ_TABLEAU_SESSION_LIMIT` | `48` | photos per table in 24 hours |
| `READ_TABLEAU_APP_LIMIT` | `150` | photos for the whole app in 24 hours; `0` switches it off |

Retakes and failed reads count toward the limits: they also cost money. The app-wide limit is there because anyone can get an anonymous account.

## Cost and speed (estimates)

Prices: Claude Opus 5.6 costs $4 per million input tokens and $20 per million output tokens; cache reads cost $0.20. As of 2026-12-10.

| Part of one look | Tokens | Cost |
| --- | --- | --- |
| Photo, at the largest size the model uses | up to 4,784 | $0.019 |
| Instructions, card names, symbol strip | about 3,500 | $0.018 the first time, $0.001 within 5 minutes |
| Answer with thinking, a guess for 10 to 15 stacks | 1,500 to 3,500 | $0.03 to $0.07 |

That is about $0.05 to $0.11 per look, so **about $0.10 to $0.22 per photo with two looks**. Four players with two photos each: about $0.80 to $1.75 a game. At the app-wide limit, one day costs about $33 at most, more if answers are longer than this guess.

Two looks are the default because a wrong number that nobody checks is the worst result, and a second look catches errors that are not the same both times. It does not catch an error both looks make. They run at the same time, so the wait is that of the slower one. Whether it is worth double the price is not known yet: run the script with `--passes 1` and `--passes 2` and compare the silent errors.

The wait has not been measured. The goal of 20 seconds depends mostly on the length of the answer. If it is too slow, try `--effort low` first.

## Privacy

- The function neither stores nor logs photos or readings. It logs token counts, times and error codes.
- The database keeps who scanned how many photos and when, for 7 days.
- Photos go to Anthropic. Claude Opus 5.6 requires 30 days of data retention there, so do not promise that photos are deleted at once. The store privacy forms and the privacy policy must say this.

## Measuring accuracy

```
npm install --prefix scripts/scan-eval
export ANTHROPIC_API_KEY=...
node scripts/scan-eval/run.mjs --photos ~/tables --labels ~/tables/labels.json --limit 3
node scripts/scan-eval/run.mjs --photos ~/tables --labels ~/tables/labels.json
```

100 photos with two looks cost about $10 to $22. The script uses the shipped prompt, checks and catalog. It prints totals only, so the set stays sealed; `--show-errors` names photos and cards, so use that on a separate practice set. After a stop, run the same command again: finished photos are kept in `<photos>/.scan-eval`. It gives no result while any photo is unread.

Labels: copy `scripts/scan-eval/labels.template.json`.

- One entry per card name in a photo, with the number of copies, also when they lie in two stacks.
- `kind` is `citizen`, `monster` or `domain`. Leave the duke out.
- `"starter": true` for a starting Peasant or Knight, the one without a symbol at the top right.
- `tokens`: the value, or `null` when that token is not in the photo. Leave `tokens` out to skip them.
- Label from the real cards on the table, not from the photo.

Reading the result:

- **Card counts exactly right** is the number for the 98% goal. It is what was read before the player answers anything. A missed card and an invented card are both errors.
- **Silent errors** are wrong counts without a check. Lower these first.
- With about 1,000 labeled counts, a result of 98% has an interval of about 97% to 98.7%.

If you change the prompt after looking at errors, use new photos for the final check.

## Known gaps

- 154 of the 233 catalog cards have one source. A hidden value on one of those is a check. Photos of the real cards would remove these checks (docs/card-catalog.md).
- Cards whose names cannot be read are not recognized as the same card in two photos.
- The app has no fields for Goods, Nobles and Tomes from Crimson Seas.
- Points on a player board are read only when the marker is clearly visible.

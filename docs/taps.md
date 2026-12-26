# Taps to score at the end of a game

Goal: under 10 taps per player.

| Case | In the app | Camera | Total | First time on a phone |
| --- | --- | --- | --- | --- |
| Duke and tokens in the photo, everything readable | 2 | 2 | **4** | 5 |
| Two counts unclear, no gold, fight or mana left | 3 | 2 | **5** | 6 |
| Two counts unclear, gold, fight and mana not in the photo | 7 | 2 | **9** | 10 |
| Duke and all four tokens not in the photo, one count unclear | 8 | 2 | **10** | 11 |
| Photo reader not available: 8 numbers by hand | 12 | 2 | 14 | 15 |
| One phone, four players (4, 9, 5 and 4 taps) | 14 | 8 | **22** | 23 |

The last two photo rows show the limit: the goal is missed when neither the duke nor the tokens are in the photo, and by one tap on first use in the case above it. More than 28 victory points outside the photo add 3 taps. The Score screen asks for the duke and tokens in the photo for this reason.

## Tap by tap

| Step | Taps | When |
| --- | --- | --- |
| Photograph my cards | 1 | always |
| Shutter, Use Photo (the phone's camera) | 2 | per photo |
| Send photos | 1 | once per phone |
| Pick the duke | 1 | the photo does not clearly show it |
| Answer a question | 1 | per count the reader is not sure of, if this duke scores it |
| Gold, fight, mana, victory points | 1 each | not in the photo, up to 28; more than 28 takes 4 taps for two digits |
| None left | 1 | sets all missing tokens to 0 |
| Save | 1 | always |
| Photograph the next player's cards | 1 | one phone for several players, in place of the first step |

## How it is measured

`node scripts/e2e/scan-taps.mjs` plays these cases on the exported web app at iPhone 15 and Pixel 7 size against the local database, and fails when a case takes more taps than stated here. The photo reader is replaced by fixed answers: this measures taps, not how well cards are read. The camera's 2 taps are added by the script, not measured. The clock is not measured either; the script plays the four-player table in about 13 seconds with a reader that answers in 0.7 seconds, and a real reader takes much longer.

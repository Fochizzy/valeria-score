# Photo scoring

Photo -> `supabase/functions/read-tableau` (Claude vision) -> `PhotoReading`
-> `lib/scan` merges photos, looks names up in the catalog, and returns the
score inputs plus a list of things for the player to check. Nothing uncertain
is ever filled in silently. The shared contract is
`supabase/functions/_shared/tableau/types.ts`.

```ts
import { readTableau, ScanError } from '@/lib/scan/client'
import { applyCheckAnswer, detectDuke, toScoreSuggestion } from '@/lib/scan'

const readings = await readTableau({ sessionId, photos })
const duke = detectDuke(readings) // ask the player to confirm
let suggestion = toScoreSuggestion(readings, dukeSlug)
suggestion = applyCheckAnswer(suggestion, check.id, { optionId: 'n:3' })
```

A suggestion is plain JSON and never changes in place. Everything in it is
worked out again from the readings and the answers. Turn photos upright before
sending: neither the server nor the model reads the EXIF rotation.

Setup, cost, limits, privacy and measuring: docs/photo-scoring.md.

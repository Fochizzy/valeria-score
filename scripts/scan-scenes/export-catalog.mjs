// The catalog and dukes as JSON for generate.py.
//   node --experimental-strip-types scripts/scan-scenes/export-catalog.mjs catalog.json
import fs from 'node:fs'
import { cards as dukes } from '../../data/cards.ts'
import { CARD_CATALOG } from '../../supabase/functions/_shared/tableau/catalog.ts'

fs.writeFileSync(
  process.argv[2],
  JSON.stringify({ cards: CARD_CATALOG, dukes: dukes.map(({ slug, name }) => ({ slug, name })) })
)

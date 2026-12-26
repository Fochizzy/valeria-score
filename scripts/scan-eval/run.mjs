// Measures photo scoring on labeled photos, with the prompt, checks and catalog
// the app uses. See docs/photo-scoring.md, "Measuring accuracy".
//
//   npm install --prefix scripts/scan-eval
//   ANTHROPIC_API_KEY=... node scripts/scan-eval/run.mjs --photos <dir> --labels <labels.json>

import { createHash } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { KNOWN_CARD_NAMES } from '../../supabase/functions/_shared/tableau/catalog.ts'
import { buildReadRequest } from '../../supabase/functions/_shared/tableau/prompt.ts'
import {
  DEFAULT_EFFORT,
  DEFAULT_MODEL,
  DEFAULT_PASSES,
  readPhoto,
} from '../../supabase/functions/_shared/tableau/read-photo.ts'
import { PHOTO_LIMITS, targetPhotoSize } from '../../lib/scan/photo-size.ts'
import { checkLabels, comparePhoto, summarize, wilson } from './score.mjs'

const USAGE = `Usage: node scripts/scan-eval/run.mjs --photos <dir> --labels <labels.json>
  --model <id>          default ${DEFAULT_MODEL}
  --second-model <id>   model for the second look, default the same
  --effort <level>      default ${DEFAULT_EFFORT}
  --passes <1|2>        looks per photo, default ${DEFAULT_PASSES}
  --concurrency <n>     photos at the same time, default 3
  --limit <n>           only the first n photos, for a cheap trial run
  --out <dir>           saved readings, to go on after a stop (default <photos>/.scan-eval)
  --show-errors         also print what was wrong in which photo. This unseals the set.`

const { values: args } = parseArgs({
  options: {
    photos: { type: 'string' },
    labels: { type: 'string' },
    model: { type: 'string', default: DEFAULT_MODEL },
    'second-model': { type: 'string' },
    effort: { type: 'string', default: DEFAULT_EFFORT },
    passes: { type: 'string', default: String(DEFAULT_PASSES) },
    concurrency: { type: 'string', default: '3' },
    limit: { type: 'string' },
    out: { type: 'string' },
    'show-errors': { type: 'boolean', default: false },
    help: { type: 'boolean', default: false },
  },
})
if (args.help || !args.photos || !args.labels) {
  console.log(USAGE)
  process.exit(args.help ? 0 : 1)
}

const wholeNumber = (name, max) => {
  const value = Number(args[name])
  if (!Number.isInteger(value) || value < 1 || value > max) {
    throw new Error(`--${name} must be a whole number from 1 to ${max}`)
  }
  return value
}
const settings = {
  model: args.model,
  secondModel: args['second-model'] ?? null,
  effort: args.effort,
  passes: wholeNumber('passes', 2),
}
const concurrency = wholeNumber('concurrency', 10)
const labels = checkLabels(JSON.parse(await readFile(args.labels, 'utf8')))
const chosen = args.limit ? labels.slice(0, wholeNumber('limit', 100_000)) : labels
const out = args.out ?? path.join(args.photos, '.scan-eval')

const [{ default: Anthropic }, { default: sharp }] = await Promise.all([
  import('@anthropic-ai/sdk'),
  import('sharp'),
]).catch(() => {
  throw new Error('First run: npm install --prefix scripts/scan-eval')
})
const client = new Anthropic({ maxRetries: 4 })

// $ per million tokens: input, output, cache read. As of 2026-12-10.
const PRICES = {
  'claude-opus-5-6': [4, 20, 0.2],
  'claude-sonnet-5-6': [2, 10, 0.1],
}
function price(model, usage) {
  const rate = PRICES[model]
  if (!rate) return NaN
  return (
    (usage.input_tokens * rate[0] +
      usage.output_tokens * rate[1] +
      (usage.cache_read_input_tokens ?? 0) * rate[2] +
      (usage.cache_creation_input_tokens ?? 0) * rate[0] * 1.25) /
    1e6
  )
}

/** The same steps as in the app: upright, scaled down, JPEG. */
async function preparePhoto(file) {
  const upright = await sharp(file).rotate().toBuffer({ resolveWithObject: true })
  const size = targetPhotoSize(upright.info.width, upright.info.height)
  const data = await sharp(upright.data)
    .resize(size.width, size.height, { fit: 'fill' })
    .jpeg({ quality: PHOTO_LIMITS.jpegQuality * 100 })
    .toBuffer()
  return { base64: data.toString('base64'), mediaType: 'image/jpeg', ...size }
}

async function readOne(label) {
  const photo = await preparePhoto(path.join(args.photos, label.file))
  // Another prompt, catalog, setting or photo is another reading.
  const request = buildReadRequest({ photo, ...settings, knownCardNames: KNOWN_CARD_NAMES })
  const key = createHash('sha256').update(JSON.stringify([request, settings])).digest('hex')
  const saved = path.join(out, `${key.slice(0, 32)}.json`)
  try {
    return JSON.parse(await readFile(saved, 'utf8'))
  } catch (error) {
    if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error
  }

  let cost = 0
  const started = performance.now()
  const reading = await readPhoto(photo, settings, KNOWN_CARD_NAMES, async (body) => {
    const response = await client.beta.messages.create(body, { timeout: 180_000 })
    cost += price(body.model, response.usage)
    return response
  })
  const result = { reading, cost, seconds: (performance.now() - started) / 1000 }
  await mkdir(out, { recursive: true })
  await writeFile(`${saved}.part`, JSON.stringify(result))
  await rename(`${saved}.part`, saved)
  return result
}

const done = new Array(chosen.length)
const failures = []
let next = 0
let finished = 0
let stop = false
await Promise.all(
  Array.from({ length: Math.min(concurrency, chosen.length) }, async () => {
    while (next < chosen.length && !stop) {
      const index = next++
      try {
        done[index] = await readOne(chosen[index])
      } catch (error) {
        failures.push(error)
        // A wrong key or an empty account fails every photo: stop at once.
        if ([401, 402, 403, 404].includes(error?.status)) stop = true
      }
      finished += 1
      process.stderr.write(`\r${finished}/${chosen.length} photos`)
    }
  })
)
process.stderr.write('\n')

if (failures.length > 0) {
  const kinds = failures.map((error) => error?.status ?? error?.code ?? error?.message)
  console.error(`${failures.length} photos were not read (${[...new Set(kinds)].join(', ')}).`)
  console.error('Run the same command again to go on; finished photos are kept. No result yet:')
  console.error('leaving photos out would make the accuracy look better than it is.')
  process.exit(1)
}

const compared = done.map(({ reading }, index) => comparePhoto(chosen[index], reading))
const { cards, kinds } = summarize(compared.flat())
const percent = (part, total) => (total === 0 ? 'none' : `${((100 * part) / total).toFixed(1)}%`)
const interval = (part, total) => {
  const [low, high] = wilson(part, total)
  return `95% interval ${(100 * low).toFixed(1)}% to ${(100 * high).toFixed(1)}%`
}

console.log(
  `${chosen.length} photos, ${settings.model}, effort ${settings.effort}, looks per photo: ${settings.passes}`
)
console.log(
  `\nCard counts exactly right: ${percent(cards.right, cards.total)} (${cards.right}/${cards.total}), ${interval(cards.right, cards.total)}`
)
console.log(`Goal of 98%: ${cards.right >= cards.total * 0.98 ? 'reached' : 'not reached'}`)
console.log(
  `Silent errors (wrong, and nothing to check): ${cards.silent}, ${percent(cards.silent, cards.wrong)} of the errors, ${percent(cards.silent, cards.total)} of all counts, ${interval(cards.silent, cards.total)}`
)
console.log(
  `Counts marked for a check: ${percent(cards.asked, cards.total)}, ${(cards.asked / chosen.length).toFixed(1)} per photo at most (the app skips those that do not score)`
)
console.log('\nBy kind:')
for (const [kind, { total, right, silent }] of Object.entries(kinds)) {
  console.log(
    `  ${kind.padEnd(8)} ${percent(right, total).padStart(6)} right (${right}/${total}), ${silent} silent errors`
  )
}

const seconds = done.map((each) => each.seconds).sort((a, b) => a - b)
const at = (share) => seconds[Math.min(seconds.length - 1, Math.floor(share * seconds.length))]
const cost = done.reduce((sum, each) => sum + (each.cost ?? NaN), 0)
console.log(
  `\nTime per photo: ${at(0.5).toFixed(1)} s typical, ${at(0.9).toFixed(1)} s for the slowest 1 in 10`
)
console.log(
  Number.isNaN(cost)
    ? 'Cost: no price known for this model'
    : `Cost: $${cost.toFixed(2)}, $${(cost / chosen.length).toFixed(3)} per photo`
)

if (args['show-errors']) {
  console.log('\nErrors:')
  compared.forEach((results, index) => {
    for (const each of results.filter(({ right }) => !right)) {
      const outcome = each.silent ? 'SILENT' : 'marked for a check'
      console.log(
        `  ${chosen[index].file}: ${each.kind} ${each.name ?? '(no name)'}: ${each.count} read, ${each.expected} there, ${outcome}`
      )
    }
  })
}

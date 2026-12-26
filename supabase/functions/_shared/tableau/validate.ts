import { isStarterName } from './names.ts'
import type {
  CardKind,
  CardReading,
  DoubtField,
  MonsterType,
  PhotoReading,
  SymbolCounts,
  TokenKey,
  TokenReading,
} from './types.ts'

// Turns whatever the model returned into a PhotoReading. Anything malformed
// stays in the result as a doubt for the player; nothing disappears quietly.

const KINDS: readonly CardKind[] = ['citizen', 'monster', 'domain', 'duke', 'unknown']
const TYPES: readonly MonsterType[] = ['minion', 'beast', 'lieutenant', 'boss', 'warden', 'unknown']
const FIELDS: readonly DoubtField[] = ['kind', 'name', 'count', 'symbols', 'points', 'type']
const TOKENS: readonly TokenKey[] = ['gold', 'magic', 'fight', 'vp']

const MAX_ENTRIES = 120
const MAX_COUNT = 30
const MAX_POINTS = 20
const MAX_SYMBOLS = 4
const MAX_TOKENS = 500

const UNREADABLE = 'The photo could not be read. Take it again.'
const UNCLEAR = 'This part of the photo is unclear.'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isCount = (value: unknown, max: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max

function cleanText(value: unknown, maxLength: number): string | null {
  if (typeof value !== 'string') return null
  const text = value
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!text) return null
  return text.length > maxLength ? `${text.slice(0, maxLength - 1).trimEnd()}…` : text
}

function readBox(value: unknown, size: { width: number; height: number }): CardReading['box'] {
  if (!Array.isArray(value) || value.length !== 4) return null
  if (!value.every((edge) => typeof edge === 'number' && Number.isFinite(edge))) return null
  const [left, right] = [value[0], value[2]].map((x) => Math.min(1, Math.max(0, x / size.width)))
  const [top, bottom] = [value[1], value[3]].map((y) => Math.min(1, Math.max(0, y / size.height)))
  if (right <= left || bottom <= top) return null
  return { x: left, y: top, w: right - left, h: bottom - top }
}

export function boxOverlap(a: CardReading['box'], b: CardReading['box']) {
  if (!a || !b) return 0
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)
  if (w <= 0 || h <= 0) return 0
  return (w * h) / (a.w * a.h + b.w * b.h - w * h)
}

function readSymbols(value: unknown): { symbols: SymbolCounts; ok: boolean } {
  const source = isRecord(value) ? value : {}
  let ok = true
  const read = (key: string) => {
    if (isCount(source[key], MAX_SYMBOLS)) return source[key]
    ok = false
    return 0
  }
  return {
    symbols: {
      hammer: read('worker'),
      helmet: read('soldier'),
      key: read('shadow'),
      holy: read('holy'),
    },
    ok,
  }
}

function readCard(value: unknown, size: { width: number; height: number }): CardReading {
  const source = isRecord(value) ? value : {}
  const unsure = new Set<DoubtField>()

  const declared = source.unsure
  if (Array.isArray(declared)) {
    for (const field of declared) {
      if (FIELDS.includes(field)) unsure.add(field)
      else FIELDS.forEach((each) => unsure.add(each))
    }
  } else {
    FIELDS.forEach((each) => unsure.add(each))
  }

  let kind = source.kind as CardKind
  if (!KINDS.includes(kind)) kind = 'unknown'
  if (kind === 'unknown') unsure.add('kind')

  const name = cleanText(source.name, 60)
  if (name === null && source.name !== null) unsure.add('name')

  let count = 1
  if (isCount(source.count, MAX_COUNT) && source.count > 0) count = source.count
  else unsure.add('count')

  const { symbols, ok: symbolsOk } = readSymbols(source.symbols)
  let points: number | null = null
  if (isCount(source.points, MAX_POINTS)) points = source.points
  let monsterType: MonsterType | null = null
  // The card says Titan; the app has always called it lieutenant.
  if (source.monster_type === 'titan') monsterType = 'lieutenant'
  else if (TYPES.includes(source.monster_type as MonsterType)) {
    monsterType = source.monster_type as MonsterType
  }

  // Keep only what this kind of card has, and doubt what it should have.
  if (kind === 'citizen' || kind === 'domain') {
    // Every citizen and domain has a symbol; only starting cards have none.
    const total = symbols.hammer + symbols.helmet + symbols.key + symbols.holy
    const starter = kind === 'citizen' && isStarterName(name)
    if (!symbolsOk || (total === 0 && !starter)) unsure.add('symbols')
  } else if (kind !== 'unknown') {
    symbols.hammer = symbols.helmet = symbols.key = symbols.holy = 0
    unsure.delete('symbols')
  }
  if (kind === 'monster' || kind === 'domain') {
    if (points === null) unsure.add('points')
  } else if (kind !== 'unknown') {
    points = null
    unsure.delete('points')
  }
  if (kind === 'monster') {
    if (monsterType === null) unsure.add('type')
  } else if (kind !== 'unknown') {
    monsterType = null
    unsure.delete('type')
  }

  const certain = unsure.size === 0
  return {
    name,
    kind,
    count,
    symbols,
    points,
    monsterType,
    certain,
    doubt: certain ? null : cleanText(source.doubt, 120) ?? UNCLEAR,
    box: readBox(source.box, size),
    unsure: FIELDS.filter((field) => unsure.has(field)),
  }
}

function readTokens(value: unknown, size: { width: number; height: number }) {
  const tokens: TokenReading = {
    gold: null,
    magic: null,
    fight: null,
    vp: null,
    certain: true,
    doubt: null,
  }
  const unsure = new Set<TokenKey>()
  const boxes: NonNullable<TokenReading['boxes']> = {}
  let lost = !Array.isArray(value)

  for (const entry of Array.isArray(value) ? value : []) {
    const source = isRecord(entry) ? entry : {}
    const key = source.kind as TokenKey
    if (!TOKENS.includes(key)) {
      lost = true
      continue
    }
    const total = isCount(source.total, MAX_TOKENS) ? source.total : null
    if (total === null || source.unsure !== false) unsure.add(key)
    // A second pile of the same token adds up, but is worth a look.
    if (tokens[key] !== null) unsure.add(key)
    if (total !== null) tokens[key] = (tokens[key] ?? 0) + total
    boxes[key] ??= readBox(source.box, size)
    tokens.doubt ??= unsure.has(key) ? cleanText(source.doubt, 120) : null
  }

  if (lost) TOKENS.forEach((key) => unsure.add(key))
  tokens.unsure = TOKENS.filter((key) => unsure.has(key))
  tokens.certain = unsure.size === 0
  if (!tokens.certain) tokens.doubt ??= 'The tokens are hard to count in this photo.'
  tokens.boxes = boxes
  return tokens
}

export function unreadablePhoto(problem = UNREADABLE): PhotoReading {
  return {
    cards: [],
    tokens: { gold: null, magic: null, fight: null, vp: null, certain: true, doubt: null, unsure: [] },
    problem,
  }
}

/**
 * @param size the pixel size the model saw the photo at (`visionSize`).
 */
export function validateReading(
  output: unknown,
  size: { width: number; height: number }
): PhotoReading {
  if (!isRecord(output) || !Array.isArray(output.cards)) return unreadablePhoto()

  const cards = output.cards.slice(0, MAX_ENTRIES).map((card) => readCard(card, size))
  let problem = cleanText(output.problem, 160)
  if (problem === null && output.problem !== null) problem = UNREADABLE
  if (output.cards.length > MAX_ENTRIES) problem ??= 'Too many cards in one photo. Take a photo of each area.'

  // The same card reported twice shows up as two entries in the same place.
  cards.forEach((card, index) => {
    const twin = cards.slice(0, index).some(
      (other) =>
        other.kind === card.kind &&
        other.name === card.name &&
        boxOverlap(other.box, card.box) > 0.6
    )
    if (!twin) return
    card.unsure = FIELDS.filter((field) => field === 'count' || card.unsure?.includes(field))
    card.countAlternatives = [0]
    card.certain = false
    card.doubt ??= 'This may be the same stack counted twice.'
  })

  return { cards, tokens: readTokens(output.tokens, size), problem }
}

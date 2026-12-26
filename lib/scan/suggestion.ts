import { cards as dukes } from '../../data/cards.ts'
import type { StatKey } from '../../data/cards.ts'
import { CARD_CATALOG } from '../../supabase/functions/_shared/tableau/catalog.ts'
import { isStarterName } from '../../supabase/functions/_shared/tableau/names.ts'
import { createEmptyInputs } from '../scoring.ts'
import { cardId, findOverlaps, mergeTokens, TOKEN_KEYS } from './merge.ts'
import type { Overlap, TokenPile } from './merge.ts'
import { doubtThinFans } from './thin-fans.ts'
import { resolveCard, sameSymbols } from './resolve-card.ts'
import type { CardLookup } from './resolve-card.ts'
import type {
  Check,
  CheckAnswer,
  CheckOption,
  MonsterType,
  PhotoReading,
  ResolvedCard,
  ScoreSuggestion,
  SymbolCounts,
  TokenKey,
} from './types.ts'

// The suggestion is always worked out again from the readings and the answers,
// so any order of answers, retakes and added photos gives the same result.

const SYMBOLS = ['hammer', 'helmet', 'key', 'holy'] as const
const SYMBOL_NAMES = { hammer: 'Worker', helmet: 'Soldier', key: 'Shadow', holy: 'Holy' }
const TYPE_KEYS: Partial<Record<MonsterType, StatKey>> = {
  boss: 'bossCount',
  lieutenant: 'lieutenantCount',
  beast: 'beastCount',
  minion: 'minionCount',
}
// The names the app shows, as in data/statMeta.ts (which node cannot import:
// it loads pictures). Printed cards and rules say Titan, magic and strength.
const TYPE_NAMES = { boss: 'Boss', lieutenant: 'Lieutenant', beast: 'Beast', minion: 'Minion' }
const TOKEN_NAMES: Record<TokenKey, string> = {
  gold: 'gold',
  magic: 'mana',
  fight: 'fight',
  vp: 'victory points',
}
const MAX_NUMBER = 999

type Answers = Record<string, CheckAnswer>
type ScoredKeys = ReadonlySet<StatKey>

const photoName = (index: number) => `photo ${index + 1}`
const numberOption = (value: number): CheckOption => ({
  id: `n:${value}`,
  label: value === 0 ? 'None' : String(value),
})
const unique = <T>(values: readonly T[]) => [...new Set(values)]

/** The number an answer stands for, from the stepper or a number button. */
function answeredNumber(answer: CheckAnswer | undefined): number | null {
  if (!answer) return null
  const value =
    'value' in answer
      ? answer.value
      : answer.optionId.startsWith('n:')
        ? Number(answer.optionId.slice(2))
        : NaN
  return Number.isInteger(value) && value >= 0 && value <= MAX_NUMBER ? value : null
}

/** What follows the prefix of a chosen option, such as "boss" in "t:boss". */
function answeredChoice(answer: CheckAnswer | undefined, prefix: string): string | null {
  if (!answer || !('optionId' in answer)) return null
  return answer.optionId.startsWith(prefix) ? answer.optionId.slice(prefix.length) : null
}

const symbolsId = (symbols: SymbolCounts) =>
  `s:${SYMBOLS.map((symbol) => symbols[symbol]).join('')}`

function symbolsFromChoice(choice: string | null): SymbolCounts | null {
  if (!choice || !/^\d{4}$/.test(choice)) return null
  const [hammer, helmet, key, holy] = [...choice].map(Number)
  return { hammer, helmet, key, holy }
}

function symbolsLabel(symbols: SymbolCounts) {
  const parts = SYMBOLS.filter((symbol) => symbols[symbol] > 0).map((symbol) =>
    symbols[symbol] === 1 ? SYMBOL_NAMES[symbol] : `${symbols[symbol]} ${SYMBOL_NAMES[symbol]}`
  )
  return parts.length > 0 ? parts.join(' + ') : 'No symbol'
}

function countChoices(count: number, alternatives: readonly number[]) {
  // A fanned stack hides cards more often than it shows too many.
  const values = unique([count, ...alternatives, count - 1, count + 1, count + 2])
    .filter((value) => value >= 0 && (value > 0 || alternatives.includes(0)))
    .slice(0, 5)
  return values.sort((a, b) => a - b).map(numberOption)
}

const hasSymbols = (symbols: SymbolCounts) => SYMBOLS.some((symbol) => symbols[symbol] > 0)

/**
 * The domains a card without a readable name can be: all that have at least
 * the symbols that were seen. The rest of its column may be covered.
 */
function possibleDomains(seen: SymbolCounts, complete: boolean) {
  const total = (symbols: SymbolCounts) =>
    SYMBOLS.reduce((sum, symbol) => sum + symbols[symbol], 0)
  return CARD_CATALOG.filter(
    ({ kind, symbols }) =>
      kind === 'domain' &&
      SYMBOLS.every((symbol) =>
        complete ? symbols[symbol] === seen[symbol] : symbols[symbol] >= seen[symbol]
      )
  ).sort((a, b) => total(a.symbols) - total(b.symbols))
}

const isCoveredDomain = ({ card, inCatalog }: CardLookup) =>
  card.kind === 'domain' && !card.name && !inCatalog

function symbolChoices(seen: SymbolCounts, lookup: CardLookup, scored: ScoredKeys) {
  const none = { hammer: 0, helmet: 0, key: 0, holy: 0 }
  const one = SYMBOLS.map((symbol) => ({ ...none, [symbol]: 1 }))
  const covered = isCoveredDomain(lookup)
  // A domain has up to four symbols, so single ones would not be enough.
  const all = covered
    ? [...(hasSymbols(seen) ? [seen] : []), ...possibleDomains(seen, false).map((card) => card.symbols)]
    : [seen, ...lookup.alternatives.symbols, ...one, none]
  // Symbols that do not score make no difference: do not offer both.
  const matters = (a: SymbolCounts, b: SymbolCounts) =>
    SYMBOLS.some((symbol) => scored.has(symbol) && a[symbol] !== b[symbol])
  const starter = isStarterName(lookup.card.name)
  const kept: SymbolCounts[] = []
  for (const symbols of all) {
    const same = kept.some((other) =>
      starter ? sameSymbols(other, symbols) : !matters(other, symbols)
    )
    if (!same) kept.push(symbols)
  }
  // What was seen may be misread: other domains too, while the list is short.
  for (const { symbols } of covered ? possibleDomains(none, false) : []) {
    if (kept.length >= 8) break
    if (!kept.some((other) => !matters(other, symbols))) kept.push(symbols)
  }
  // One option can stand for several domains here, so name only what scores.
  const shown = (symbols: SymbolCounts) =>
    covered
      ? { ...none, ...Object.fromEntries(SYMBOLS.filter((key) => scored.has(key)).map((key) => [key, symbols[key]])) }
      : symbols
  return kept.map((symbols) => ({
    id: symbolsId(symbols),
    label: covered && !hasSymbols(shown(symbols)) ? 'None of these' : symbolsLabel(shown(symbols)),
  }))
}

type CardResult = { card: ResolvedCard; checks: Check[] }

function settleCard(
  reading: PhotoReading['cards'][number],
  place: { photoIndex: number; id: string },
  scored: ScoredKeys,
  answers: Answers
): CardResult {
  const { photoIndex, id } = place
  const checks: Check[] = []
  const input = { ...reading }
  const kindAnswer = answeredChoice(answers[`${id}:kind`], 'k:')
  const notMine = kindAnswer === 'none'
  if (kindAnswer === 'citizen' || kindAnswer === 'monster' || kindAnswer === 'domain') {
    if (input.kind !== kindAnswer) {
      // Read as something else, so the parts this kind needs were not read.
      const parts =
        kindAnswer === 'citizen'
          ? (['symbols'] as const)
          : kindAnswer === 'monster'
            ? (['points', 'type'] as const)
            : (['points', 'symbols'] as const)
      input.unsure = unique([...(input.unsure ?? []), ...parts])
    }
    input.kind = kindAnswer
    input.unsure = (input.unsure ?? []).filter((field) => field !== 'kind')
    input.certain = input.unsure.length === 0
  }

  const lookup = resolveCard(input)
  const { card } = lookup
  const unsure = new Set(card.unsure)
  const symbolKeys = SYMBOLS.filter((symbol) => scored.has(symbol))
  const typeKeys = (Object.values(TYPE_KEYS) as StatKey[]).filter((key) => scored.has(key))
  const starterMatters = scored.has('citizenCount') && isStarterName(card.name)

  const resolved: ResolvedCard = {
    id,
    photoIndex,
    name: card.name,
    kind: card.kind === 'duke' ? 'unknown' : card.kind,
    count: card.count,
    symbols: card.symbols,
    points: card.points,
    monsterType: card.monsterType,
    box: card.box,
    inCatalog: lookup.inCatalog,
    starter: false,
    open: false,
    excluded: notMine,
  }
  if (notMine) return { card: resolved, checks }

  const label = card.name ?? (card.kind === 'unknown' ? 'this card' : `this ${card.kind}`)
  const ask = (check: Omit<Check, 'id' | 'photoIndex' | 'box' | 'reason'>, reason?: string) => {
    checks.push({
      id: `${id}:${check.kind}`,
      photoIndex,
      box: card.box,
      reason: reason ?? card.doubt ?? 'Hard to read in the photo.',
      ...check,
    })
  }
  const finish = (): CardResult => {
    resolved.open = checks.length > 0
    return { card: resolved, checks }
  }

  if (unsure.has('kind') || card.kind === 'unknown') {
    ask({
      kind: 'kind',
      title: card.name ? `What is ${card.name}?` : 'What is this card?',
      options: [
        { id: 'k:citizen', label: 'Citizen' },
        { id: 'k:monster', label: 'Monster' },
        { id: 'k:domain', label: 'Domain' },
        { id: 'k:none', label: 'Not mine' },
      ],
      suggestedOptionId: card.kind === 'unknown' ? null : `k:${card.kind}`,
      allowNumber: false,
      currentNumber: null,
      affects: [...scored].filter((key) => !TOKEN_KEYS.includes(key as TokenKey)),
    })
    // The other questions depend on this one.
    return finish()
  }

  const countAnswer = answeredNumber(answers[`${id}:count`])
  if (countAnswer !== null) {
    resolved.count = countAnswer
    unsure.delete('count')
  }

  if (card.kind === 'citizen' || card.kind === 'domain') {
    const answer = symbolsFromChoice(answeredChoice(answers[`${id}:symbols`], 's:'))
    if (answer) {
      resolved.symbols = answer
      unsure.delete('symbols')
    }
  }
  resolved.starter =
    card.kind === 'citizen' &&
    isStarterName(card.name) &&
    SYMBOLS.every((symbol) => resolved.symbols[symbol] === 0)
  const symbolsOpen =
    unsure.has('symbols') &&
    ((card.kind === 'citizen' && (symbolKeys.length > 0 || starterMatters)) ||
      (card.kind === 'domain' && symbolKeys.length > 0))

  const pointsAnswer = answeredNumber(answers[`${id}:points`])
  if (pointsAnswer !== null) {
    resolved.points = pointsAnswer
    unsure.delete('points')
  }
  const typeAnswer = answeredChoice(answers[`${id}:type`], 't:')
  if (typeAnswer) {
    resolved.monsterType = typeAnswer as MonsterType
    unsure.delete('type')
  }

  const countAffects: StatKey[] = []
  if (card.kind === 'citizen') countAffects.push('citizenCount')
  if (card.kind === 'monster') {
    countAffects.push('monstersCount', 'monsterPoints')
    const typeKey = resolved.monsterType ? TYPE_KEYS[resolved.monsterType] : undefined
    if (typeKey) countAffects.push(typeKey)
  }
  if (card.kind === 'domain') countAffects.push('domainCount', 'domainPoints')
  countAffects.push(...symbolKeys.filter((symbol) => symbolsOpen || resolved.symbols[symbol] > 0))
  const countKeys = countAffects.filter((key) => scored.has(key))

  if (unsure.has('count') && countKeys.length > 0) {
    ask({
      kind: 'count',
      title: `How many ${card.name ? `${card.name} cards` : `cards are in ${label}'s stack`}?`,
      options: countChoices(resolved.count, card.countAlternatives ?? []),
      suggestedOptionId: `n:${resolved.count}`,
      allowNumber: true,
      currentNumber: resolved.count,
      affects: countKeys,
    })
  }
  if (resolved.count === 0) return finish()

  if (symbolsOpen) {
    const options = symbolChoices(resolved.symbols, lookup, scored)
    // Of a covered domain only the first symbols show: that is not an answer.
    const read =
      hasSymbols(resolved.symbols) &&
      !(isCoveredDomain(lookup) && possibleDomains(resolved.symbols, false).length > 1)
    ask(
      {
        kind: 'symbols',
        title: isCoveredDomain(lookup)
          ? `How many ${symbolKeys.map((key) => SYMBOL_NAMES[key]).join(', ')} symbols are on ${label}?`
          : `Which symbol is at the top right of ${label}?`,
        options,
        suggestedOptionId: read ? symbolsId(resolved.symbols) : null,
        allowNumber: false,
        currentNumber: null,
        affects: starterMatters ? [...symbolKeys, 'citizenCount'] : [...symbolKeys],
      },
      lookup.reasons.symbols
    )
  }

  if (unsure.has('points') && (card.kind === 'monster' || card.kind === 'domain')) {
    const { points } = resolved
    const likely = isCoveredDomain(lookup)
      ? unique(
          possibleDomains(resolved.symbols, !unsure.has('symbols'))
            .flatMap((domain) => domain.points ?? [])
        )
      : []
    const values =
      points === null
        ? likely.length > 1
          ? likely
          : [1, 2, 3, 4, 5, 6]
        : lookup.alternatives.points.length > 0
          ? unique([points, ...lookup.alternatives.points])
          : unique([points, Math.max(0, points - 1), points + 1])
    ask(
      {
        kind: 'points',
        title: `Which number is in the purple shield next to ${card.name ?? 'the name'}?`,
        options: values.sort((a, b) => a - b).map(numberOption),
        suggestedOptionId: points === null ? null : `n:${points}`,
        allowNumber: true,
        currentNumber: points,
        affects: [card.kind === 'monster' ? 'monsterPoints' : 'domainPoints'],
      },
      lookup.reasons.points
    )
  }

  if (unsure.has('type') && card.kind === 'monster' && typeKeys.length > 0) {
    const scoredTypes = (Object.keys(TYPE_NAMES) as (keyof typeof TYPE_NAMES)[]).filter((type) =>
      typeKeys.includes(TYPE_KEYS[type]!)
    )
    const type = resolved.monsterType
    const isScored = scoredTypes.some((each) => each === type)
    ask(
      {
        kind: 'type',
        title:
          scoredTypes.length === 1
            ? `Is ${label} a ${TYPE_NAMES[scoredTypes[0]]}?`
            : `Which type is ${label}?`,
        options: [
          ...scoredTypes.map((each) => ({ id: `t:${each}`, label: TYPE_NAMES[each] })),
          { id: 't:unknown', label: 'Another type' },
        ],
        suggestedOptionId:
          type === null || type === 'unknown' ? null : isScored ? `t:${type}` : 't:unknown',
        allowNumber: false,
        currentNumber: null,
        affects: typeKeys,
      },
      lookup.reasons.type
    )
  }
  return finish()
}

function overlapCheck(overlap: Overlap, sameByDefault: boolean, affects: StatKey[]): Check {
  const [first, second] = overlap.photos
  const { names, firstCount, secondCount } = overlap
  const whole = names.length > 1
  const most = Math.max(firstCount, secondCount)
  return {
    id: overlap.id,
    kind: 'duplicate',
    title: whole
      ? `Do photos ${first + 1} and ${second + 1} show the same cards?`
      : `Is ${names[0]} in both photos the same ${most === 1 ? 'card' : 'cards'}?`,
    reason: whole
      ? `${names.length} kinds of card are in both.`
      : `${firstCount} in ${photoName(first)}, ${secondCount} in ${photoName(second)}.`,
    photoIndex: second,
    box: null,
    options: [
      { id: 'd:same', label: whole ? 'Same cards' : `Same (${most})` },
      { id: 'd:different', label: whole ? 'Different cards' : `Different (${firstCount + secondCount})` },
    ],
    suggestedOptionId: sameByDefault ? 'd:same' : 'd:different',
    allowNumber: false,
    currentNumber: null,
    affects,
  }
}

function tokenCheck(key: TokenKey, piles: readonly TokenPile[], readings: readonly PhotoReading[]) {
  const base = {
    id: `token:${key}`,
    kind: 'token' as const,
    title: key === 'vp' ? 'How many victory point tokens?' : `How much ${TOKEN_NAMES[key]} is left?`,
    allowNumber: true,
    affects: [key] as StatKey[],
  }
  if (piles.length === 0) {
    return {
      ...base,
      reason: 'Not in the photos.',
      photoIndex: null,
      box: null,
      options: [numberOption(0)],
      suggestedOptionId: null,
      currentNumber: null,
    }
  }

  const { photoIndex } = piles[0]
  const { tokens } = readings[photoIndex]
  const sum = piles.reduce((total, pile) => total + pile.value, 0)
  const values =
    piles.length > 1
      ? [sum, ...piles.map((pile) => pile.value)]
      : [sum, ...(sum > 0 ? [sum - 1] : []), sum + 1]
  return {
    ...base,
    reason:
      piles.length > 1
        ? `In more than one photo: ${piles.map((pile) => `${pile.value} in ${photoName(pile.photoIndex)}`).join(', ')}.`
        : tokens.doubt ?? 'Hard to count in the photo.',
    photoIndex,
    box: tokens.boxes?.[key] ?? null,
    options: unique(values).sort((a, b) => a - b).map(numberOption),
    suggestedOptionId: `n:${sum}`,
    currentNumber: sum,
  }
}

const CHECK_ORDER: Check['kind'][] = [
  'photo',
  'duplicate',
  'kind',
  'count',
  'symbols',
  'type',
  'points',
  'starter',
  'none',
  'token',
]

function compute(
  readings: readonly PhotoReading[],
  dukeSlug: string,
  answers: Answers
): ScoreSuggestion {
  const duke = dukes.find((card) => card.slug === dukeSlug)
  if (!duke) throw new Error(`Unknown duke: ${dukeSlug}`)
  const scoredKeys = (Object.keys(duke.multipliers) as StatKey[]).filter(
    (key) => duke.multipliers[key] > 0
  )
  const scored: ScoredKeys = new Set(scoredKeys)
  const checks: Check[] = []

  // 1. Photos that are hard to read as a whole.
  let photoOpen = false
  readings.forEach((reading, photoIndex) => {
    const id = `p${photoIndex}:photo`
    if (reading.problem === null || answeredChoice(answers[id], 'use') !== null) return
    photoOpen = true
    const empty = reading.cards.length === 0
    checks.push({
      id,
      kind: 'photo',
      title: `Take ${photoName(photoIndex)} again?`,
      reason: reading.problem,
      photoIndex,
      box: null,
      options: [
        { id: 'retake', label: 'Take it again', action: 'retake' },
        { id: 'use', label: empty ? 'Leave it out' : 'Use it anyway' },
      ],
      suggestedOptionId: null,
      allowNumber: false,
      currentNumber: null,
      affects: scoredKeys,
    })
  })

  // 2. Each card by itself.
  const settled = readings.flatMap((reading, photoIndex) =>
    doubtThinFans(reading.cards).flatMap((card, cardIndex) =>
      card.kind === 'duke'
        ? []
        : [settleCard(card, { photoIndex, id: cardId(photoIndex, cardIndex) }, scored, answers)]
    )
  )
  const cards = settled.map(({ card }) => card)

  const keysOf = (card: ResolvedCard): StatKey[] => {
    const keys: StatKey[] = SYMBOLS.filter((symbol) => card.symbols[symbol] > 0)
    if (card.kind === 'citizen') keys.push('citizenCount')
    if (card.kind === 'domain') keys.push('domainCount', 'domainPoints')
    if (card.kind === 'monster') {
      keys.push('monstersCount', 'monsterPoints')
      const typeKey = card.monsterType ? TYPE_KEYS[card.monsterType] : undefined
      if (typeKey) keys.push(typeKey)
    }
    return keys.filter((key) => scored.has(key))
  }

  // 3. The same cards in two photos.
  const present = cards.filter(
    (card) => !card.excluded && card.count > 0 && card.kind !== 'unknown' && keysOf(card).length > 0
  )
  const byId = new Map(cards.map((card) => [card.id, card]))
  for (const overlap of findOverlaps(present)) {
    const shared = [...overlap.firstCards, ...overlap.secondCards].map((id) => byId.get(id)!)
    // A third photo of cards that are already left out needs no question.
    const first = overlap.firstCards.map((id) => byId.get(id)!)
    const second = overlap.secondCards.map((id) => byId.get(id)!)
    if (first.every((card) => card.excluded) || second.every((card) => card.excluded)) continue

    // There is one copy of each domain, so seeing it twice means one card.
    const domainsOnly = shared.every((card) => card.kind === 'domain')
    const sameByDefault = domainsOnly || overlap.names.length > 1
    const choice = answeredChoice(answers[overlap.id], 'd:')
    if (choice === null) {
      checks.push(overlapCheck(overlap, sameByDefault, unique(shared.flatMap(keysOf))))
    }
    if ((choice ?? (sameByDefault ? 'same' : 'different')) !== 'same') continue
    // For each name keep the photo that shows more of it.
    for (const name of overlap.names) {
      const total = (list: ResolvedCard[]) =>
        list.filter((card) => card.name === name).reduce((sum, card) => sum + card.count, 0)
      const drop = total(second) > total(first) ? first : second
      drop.filter((card) => card.name === name).forEach((card) => (card.excluded = true))
    }
  }
  // No questions about cards that do not count.
  for (const { card, checks: own } of settled) if (!card.excluded) checks.push(...own)

  const counted = cards.filter((card) => !card.excluded && card.count > 0)
  const add = (kind: ResolvedCard['kind'], value: (card: ResolvedCard) => number) =>
    counted
      .filter((card) => card.kind === kind)
      .reduce((sum, card) => sum + card.count * value(card), 0)

  // 4. Starting Peasants and Knights: the rules never say whether a duke
  // counts them as citizens, so the player decides.
  const starters = counted.filter((card) => card.starter)
  const starterCount = starters.reduce((sum, card) => sum + card.count, 0)
  const starterChoice = answeredChoice(answers.starter, 'c:')
  if (starters.length > 0 && scored.has('citizenCount') && starterChoice === null) {
    checks.push({
      id: 'starter',
      kind: 'starter',
      title: `Count your ${starterCount === 1 ? 'starting card' : `${starterCount} starting cards`} as citizens?`,
      reason: 'The rulebook treats starting cards as their own kind, but does not say it for dukes.',
      photoIndex: starters[0].photoIndex,
      box: starters[0].box,
      options: [
        { id: 'c:no', label: 'Do not count' },
        { id: 'c:yes', label: 'Count them' },
      ],
      suggestedOptionId: 'c:no',
      allowNumber: false,
      currentNumber: null,
      affects: ['citizenCount'],
    })
  }

  const inputs = createEmptyInputs()
  const set = (key: StatKey, value: number) => {
    if (scored.has(key)) inputs[key] = Math.max(0, value)
  }
  for (const symbol of SYMBOLS) {
    set(symbol, add('citizen', (card) => card.symbols[symbol]) + add('domain', (card) => card.symbols[symbol]))
  }
  set('citizenCount', add('citizen', (card) => (card.starter && starterChoice !== 'yes' ? 0 : 1)))
  set('monstersCount', add('monster', () => 1))
  set('monsterPoints', add('monster', (card) => card.points ?? 0))
  for (const [type, key] of Object.entries(TYPE_KEYS)) {
    set(key, add('monster', (card) => (card.monsterType === type ? 1 : 0)))
  }
  set('domainCount', add('domain', () => 1))
  set('domainPoints', add('domain', (card) => card.points ?? 0))

  // 5. A kind of card that is in no photo: none, or not photographed?
  const missing = new Set<StatKey>()
  const groups = [
    ['citizen', 'citizens', ['citizenCount', ...SYMBOLS]],
    ['monster', 'monsters', ['monstersCount', 'monsterPoints', ...Object.values(TYPE_KEYS)]],
    ['domain', 'domains', ['domainCount', 'domainPoints', ...SYMBOLS]],
  ] as const
  for (const [kind, plural, keys] of groups) {
    const affects = (keys as readonly StatKey[]).filter((key) => scored.has(key))
    const id = `none:${plural}`
    const seen = cards.some((card) => card.kind === kind)
    if (affects.length === 0 || seen || answeredChoice(answers[id], 'z:') !== null) continue
    affects.forEach((key) => missing.add(key))
    // While a photo is being taken again there is nothing to ask yet.
    if (photoOpen || readings.length === 0) continue
    checks.push({
      id,
      kind: 'none',
      title: `No ${plural}?`,
      reason: `There are no ${plural} in the photos.`,
      photoIndex: null,
      box: null,
      options: [
        { id: 'z:none', label: `I have no ${plural}` },
        { id: 'add', label: 'Add a photo', action: 'addPhoto' },
      ],
      suggestedOptionId: null,
      allowNumber: false,
      currentNumber: null,
      affects,
    })
  }

  // 6. Tokens.
  const piles = mergeTokens(readings)
  for (const key of TOKEN_KEYS) {
    if (!scored.has(key)) continue
    const answer = answeredNumber(answers[`token:${key}`])
    if (answer !== null) {
      set(key, answer)
      continue
    }
    set(key, piles[key].reduce((sum, pile) => sum + pile.value, 0))
    if (piles[key].length === 0) missing.add(key)
    if (piles[key].length !== 1 || piles[key][0].unsure) {
      checks.push(tokenCheck(key, piles[key], readings))
    }
  }

  checks.sort((a, b) => CHECK_ORDER.indexOf(a.kind) - CHECK_ORDER.indexOf(b.kind))
  const open = new Set(checks.flatMap((check) => check.affects))
  const fields: ScoreSuggestion['fields'] = {}
  for (const key of scoredKeys) {
    // Symbols can come from two kinds of card: what one kind gave is a value.
    const empty = missing.has(key) && inputs[key] === 0
    fields[key] = empty ? 'missing' : open.has(key) || missing.has(key) ? 'check' : 'sure'
  }

  return {
    dukeSlug,
    inputs,
    fields,
    checks,
    cards,
    counts: {
      citizens: add('citizen', () => 1),
      monsters: add('monster', () => 1),
      domains: add('domain', () => 1),
    },
    readings: [...readings],
    answers,
  }
}

/**
 * The score inputs that follow from the photos, for one duke, with the
 * questions that are left. Ask the player for the duke first (`detectDuke`).
 */
export function toScoreSuggestion(
  readings: readonly PhotoReading[],
  dukeSlug: string,
  answers: Answers = {}
): ScoreSuggestion {
  return compute(readings, dukeSlug, answers)
}

/**
 * A new suggestion with one check answered. An answer that does not fit the
 * check, or one that opens the camera, changes nothing.
 */
export function applyCheckAnswer(
  suggestion: ScoreSuggestion,
  checkId: string,
  answer: CheckAnswer
): ScoreSuggestion {
  const check = suggestion.checks.find(({ id }) => id === checkId)
  if (!check) return suggestion
  if ('value' in answer) {
    if (!check.allowNumber || answeredNumber(answer) === null) return suggestion
  } else {
    const option = check.options.find(({ id }) => id === answer.optionId)
    if (!option || option.action) return suggestion
  }
  return compute(suggestion.readings, suggestion.dukeSlug, {
    ...suggestion.answers,
    [checkId]: answer,
  })
}

/** Takes one answer back, so that its check is open again. */
export function undoCheckAnswer(suggestion: ScoreSuggestion, checkId: string): ScoreSuggestion {
  const { [checkId]: _removed, ...answers } = suggestion.answers
  return compute(suggestion.readings, suggestion.dukeSlug, answers)
}

/**
 * For an "All correct" button under a visible list of the values in use:
 * accepts every check that has a value. Checks without one stay open.
 */
export function acceptAllChecks(suggestion: ScoreSuggestion): ScoreSuggestion {
  let current = suggestion
  for (;;) {
    const answers: Answers = {}
    for (const check of current.checks) {
      if (check.suggestedOptionId) answers[check.id] = { optionId: check.suggestedOptionId }
    }
    if (Object.keys(answers).length === 0) return current
    current = compute(current.readings, current.dukeSlug, { ...current.answers, ...answers })
  }
}

/** For an "I have none of the rest" button: tokens not in any photo become 0. */
export function setRemainingTokensToZero(suggestion: ScoreSuggestion): ScoreSuggestion {
  const answers = { ...suggestion.answers }
  for (const check of suggestion.checks) {
    if (check.kind === 'token' && check.suggestedOptionId === null) answers[check.id] = { value: 0 }
  }
  return compute(suggestion.readings, suggestion.dukeSlug, answers)
}

/**
 * Another duke, same photos. Answers stay: they are about the cards. Only a
 * symbol answer goes when the new duke scores symbols the old one did not:
 * those were not told apart in the question.
 */
export function changeDuke(suggestion: ScoreSuggestion, dukeSlug: string): ScoreSuggestion {
  const scores = (slug: string, symbol: StatKey) =>
    (dukes.find((card) => card.slug === slug)?.multipliers[symbol] ?? 0) > 0
  const isNew = SYMBOLS.some(
    (symbol) => scores(dukeSlug, symbol) && !scores(suggestion.dukeSlug, symbol)
  )
  const answers = Object.fromEntries(
    Object.entries(suggestion.answers).filter(([id]) => !isNew || !id.endsWith(':symbols'))
  )
  return compute(suggestion.readings, dukeSlug, answers)
}

/** Answers that still hold after photos from `photoIndex` on have changed. */
function keepAnswers(
  suggestion: ScoreSuggestion,
  isChanged: (photoIndex: number) => boolean,
  readings: readonly PhotoReading[]
): Answers {
  return Object.fromEntries(
    Object.entries(suggestion.answers).filter(([id]) => {
      const photos = [...id.matchAll(/(?:^|:)p(\d+)/g)].map((match) => Number(match[1]))
      if (photos.some(isChanged)) return false
      if (!id.startsWith('token:')) return true
      // New photos of a token type ask again; otherwise the answer stands.
      const key = id.slice('token:'.length) as TokenKey
      const seen = (list: readonly PhotoReading[]) =>
        JSON.stringify(mergeTokens(list)[key].map((pile) => pile.value))
      return seen(readings) === seen(suggestion.readings)
    })
  )
}

/** "Add another photo": other cards, on top of the ones so far. */
export function addReading(suggestion: ScoreSuggestion, reading: PhotoReading): ScoreSuggestion {
  const readings = [...suggestion.readings, reading]
  return compute(readings, suggestion.dukeSlug, keepAnswers(suggestion, () => false, readings))
}

/** "Take it again": the new photo takes the place of the old one. */
export function replaceReading(
  suggestion: ScoreSuggestion,
  photoIndex: number,
  reading: PhotoReading
): ScoreSuggestion {
  if (!suggestion.readings[photoIndex]) return suggestion
  const readings = suggestion.readings.map((old, index) => (index === photoIndex ? reading : old))
  const answers = keepAnswers(suggestion, (index) => index === photoIndex, readings)
  return compute(readings, suggestion.dukeSlug, answers)
}

/** Drops one photo. Later photos move up, so their answers are asked again. */
export function removeReading(suggestion: ScoreSuggestion, photoIndex: number): ScoreSuggestion {
  if (!suggestion.readings[photoIndex]) return suggestion
  const readings = suggestion.readings.filter((_, index) => index !== photoIndex)
  const answers = keepAnswers(suggestion, (index) => index >= photoIndex, readings)
  return compute(readings, suggestion.dukeSlug, answers)
}

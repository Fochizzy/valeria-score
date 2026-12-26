import { nameSimilarity, normalizeName } from './names.ts'
import type { CardReading, DoubtField, PhotoReading, SymbolCounts, TokenKey } from './types.ts'
import { boxOverlap } from './validate.ts'

// Two independent looks at one photo. Where they agree, the answer stands;
// where they differ, the player is asked.

const TOKENS: readonly TokenKey[] = ['gold', 'magic', 'fight', 'vp']
const DIFFER = 'Two looks at this photo gave different answers.'

const sameSymbols = (a: SymbolCounts, b: SymbolCounts) =>
  a.hammer === b.hammer && a.helmet === b.helmet && a.key === b.key && a.holy === b.holy

function doubt(card: CardReading, fields: DoubtField[], reason = DIFFER): CardReading {
  if (fields.length === 0) return card
  const unsure = [...new Set([...(card.unsure ?? []), ...fields])]
  return { ...card, unsure, certain: false, doubt: card.doubt ?? reason }
}

function likeness(a: CardReading, b: CardReading) {
  const overlap = boxOverlap(a.box, b.box)
  const names = a.name && b.name ? nameSimilarity(a.name, b.name) : 0.5
  const kinds = a.kind === b.kind ? 1 : a.kind === 'unknown' || b.kind === 'unknown' ? 0.5 : 0
  // Neither the same place nor the same name: not the same stack.
  if (overlap < 0.2 && names < 0.8) return 0
  return overlap + names + kinds
}

function reconcilePair(a: CardReading, b: CardReading): CardReading {
  const fields: DoubtField[] = []
  let card: CardReading = { ...a }

  if (a.kind !== b.kind) fields.push('kind')
  if (a.name && b.name && nameSimilarity(a.name, b.name) < 0.8) fields.push('name')
  card.name = a.name ?? b.name
  if (a.count !== b.count) {
    fields.push('count')
    card.countAlternatives = [...new Set([...(a.countAlternatives ?? []), b.count])]
  }
  if (
    a.kind === b.kind &&
    (a.kind === 'citizen' || a.kind === 'domain') &&
    !sameSymbols(a.symbols, b.symbols)
  ) {
    fields.push('symbols')
  }
  if (a.points !== b.points) {
    if (a.kind === 'monster' || a.kind === 'domain') fields.push('points')
    card.points = a.points ?? b.points
  }
  if (a.kind === 'monster' && a.monsterType !== b.monsterType) {
    fields.push('type')
    card.monsterType = a.monsterType ?? b.monsterType
  }

  // A doubt in either look stays a doubt.
  const second = b.unsure ?? []
  if (second.length > 0) card.doubt = card.doubt ?? b.doubt
  return doubt(card, [...fields, ...second.filter((field) => a.kind === b.kind || field !== 'type')])
}

/** The same named cards, split into stacks another way, are no disagreement. */
function settledGroups(a: CardReading[], b: CardReading[]) {
  const key = (card: CardReading) => (card.name ? `${card.kind}:${normalizeName(card.name)}` : null)
  const settled = new Set<string>()

  for (const name of new Set(a.map(key))) {
    if (!name) continue
    const ours = a.filter((card) => key(card) === name)
    const theirs = b.filter((card) => key(card) === name)
    const all = [...ours, ...theirs]
    const total = (cards: CardReading[]) => cards.reduce((sum, card) => sum + card.count, 0)
    if (
      theirs.length > 0 &&
      total(ours) === total(theirs) &&
      all.every(
        (card) =>
          card.certain &&
          card.points === all[0].points &&
          card.monsterType === all[0].monsterType &&
          sameSymbols(card.symbols, all[0].symbols)
      )
    ) {
      settled.add(name)
    }
  }
  return (card: CardReading) => settled.has(key(card) ?? '')
}

export function reconcileReadings(first: PhotoReading, second: PhotoReading): PhotoReading {
  const isSettled = settledGroups(first.cards, second.cards)
  const rest = second.cards.filter((card) => !isSettled(card))
  const open = first.cards.filter((card) => !isSettled(card))

  const pairs = open
    .flatMap((a) => rest.map((b) => ({ a, b, score: likeness(a, b) })))
    .filter((pair) => pair.score > 0)
    .sort((x, y) => y.score - x.score)
  const partner = new Map<CardReading, CardReading>()
  const taken = new Set<CardReading>()
  for (const { a, b } of pairs) {
    if (partner.has(a) || taken.has(b)) continue
    partner.set(a, b)
    taken.add(b)
  }

  const onlyOnce = (card: CardReading) =>
    doubt(
      { ...card, countAlternatives: [...new Set([...(card.countAlternatives ?? []), 0])] },
      ['count'],
      'Only one of two looks at the photo found this.'
    )

  const cards = first.cards.map((card) => {
    if (isSettled(card)) return card
    const other = partner.get(card)
    return other ? reconcilePair(card, other) : onlyOnce(card)
  })
  for (const card of rest) if (!taken.has(card)) cards.push(onlyOnce(card))

  const tokens = { ...first.tokens, boxes: { ...second.tokens.boxes, ...first.tokens.boxes } }
  const unsure = new Set<TokenKey>([
    ...(first.tokens.unsure ?? []),
    ...(second.tokens.unsure ?? []),
  ])
  for (const key of TOKENS) {
    if (first.tokens[key] !== second.tokens[key]) unsure.add(key)
    tokens[key] = first.tokens[key] ?? second.tokens[key]
  }
  tokens.unsure = TOKENS.filter((key) => unsure.has(key))
  tokens.certain = unsure.size === 0
  tokens.doubt = tokens.certain ? null : first.tokens.doubt ?? second.tokens.doubt ?? DIFFER

  return { cards, tokens, problem: first.problem ?? second.problem }
}

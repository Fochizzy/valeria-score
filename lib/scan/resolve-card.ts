import { CARD_CATALOG } from '../../supabase/functions/_shared/tableau/catalog.ts'
import { nameSimilarity, normalizeName } from '../../supabase/functions/_shared/tableau/names.ts'
import type {
  CardReading,
  CatalogCard,
  DoubtField,
  MonsterType,
  SymbolCounts,
} from './types.ts'

const ALL_FIELDS: DoubtField[] = ['kind', 'name', 'count', 'symbols', 'points', 'type']
const SAME_NAME = 0.84
/** How far the runner-up must stay behind for a near match to count. */
const CLEAR_LEAD = 0.08

export type CardLookup = {
  /** The reading with the catalog's values where those win. */
  card: CardReading & { unsure: DoubtField[] }
  inCatalog: boolean
  /** Why a field needs a check, when the catalog is the reason. */
  reasons: Partial<Record<DoubtField, string>>
  /** Other plausible values, for one-tap answers. */
  alternatives: { symbols: SymbolCounts[]; points: number[]; type: MonsterType[] }
}

export const sameSymbols = (a: SymbolCounts, b: SymbolCounts) =>
  a.hammer === b.hammer && a.helmet === b.helmet && a.key === b.key && a.holy === b.holy

/** What is in doubt about a card; everything when the reading does not say. */
export function doubtsOf(card: CardReading): DoubtField[] {
  if (card.certain) return []
  return card.unsure && card.unsure.length > 0 ? card.unsure : ALL_FIELDS
}

const sameValues = (a: CatalogCard, b: CatalogCard) =>
  a.kind === b.kind &&
  a.points === b.points &&
  a.monsterType === b.monsterType &&
  sameSymbols(a.symbols, b.symbols)

function findInCatalog(card: CardReading, kindOpen: boolean, catalog: readonly CatalogCard[]) {
  if (!card.name) return null
  const ranked = catalog
    .filter((entry) => kindOpen || entry.kind === card.kind)
    .map((entry) => ({ entry, score: nameSimilarity(entry.name, card.name!) }))
    .sort((a, b) => b.score - a.score)
  const best = ranked[0]
  if (!best || best.score < SAME_NAME) return null

  const bestName = normalizeName(best.entry.name)
  const other = ranked.find(({ entry }) => normalizeName(entry.name) !== bestName)
  if (best.score < 1 && other && best.score - other.score < CLEAR_LEAD) return null

  // Several cards can share one name with different values. Only the one that
  // agrees with the photo may be used then.
  const namesakes = ranked
    .filter(({ entry }) => normalizeName(entry.name) === bestName)
    .map(({ entry }) => entry)
  if (namesakes.every((entry) => sameValues(entry, namesakes[0]))) {
    return namesakes.find((entry) => entry.verified) ?? namesakes[0]
  }
  return (
    namesakes.find(
      (entry) =>
        entry.kind === card.kind &&
        entry.points === card.points &&
        entry.monsterType === card.monsterType &&
        (entry.kind === 'monster' || sameSymbols(entry.symbols, card.symbols))
    ) ?? null
  )
}

/**
 * Looks a card up in the catalog. Values that two sources agree on win over
 * the photo; when the photo clearly shows something else, that is a check.
 */
export function resolveCard(
  reading: CardReading,
  catalog: readonly CatalogCard[] = CARD_CATALOG
): CardLookup {
  const unsure = new Set(doubtsOf(reading))
  const card = { ...reading }
  const reasons: CardLookup['reasons'] = {}
  const alternatives: CardLookup['alternatives'] = { symbols: [], points: [], type: [] }

  const kindOpen = unsure.has('kind') || card.kind === 'unknown'
  const entry = card.kind === 'duke' ? null : findInCatalog(card, kindOpen, catalog)

  if (entry) {
    const nameIsClear = !unsure.has('name')
    const trusted = entry.verified && nameIsClear
    // An open kind can also mean "whose card is this?", so a known kind stays
    // open and only an unknown one is filled in.
    if (card.kind === 'unknown') {
      card.kind = entry.kind
      if (trusted) unsure.delete('kind')
    }
    card.name = entry.name

    const settle = <T>(
      field: 'symbols' | 'points' | 'type',
      seen: T | null,
      known: T | null,
      equal: boolean
    ): T | null => {
      if (known === null) return seen
      const seenIsClear = seen !== null && !unsure.has(field)
      if (equal || (trusted && !seenIsClear)) {
        unsure.delete(field)
        return known
      }
      unsure.add(field)
      reasons[field] = seenIsClear
        ? 'The photo and our card list do not agree.'
        : 'Hard to read here; our card list is not confirmed for this card.'
      const others = alternatives[field] as T[]
      if (seen !== null) others.push(seen)
      others.push(known)
      return trusted || !seenIsClear ? known : seen
    }

    if (card.kind === entry.kind) {
      if (card.kind !== 'monster') {
        const none = { hammer: 0, helmet: 0, key: 0, holy: 0 }
        const seen = unsure.has('symbols') && sameSymbols(card.symbols, none) ? null : card.symbols
        card.symbols =
          settle('symbols', seen, entry.symbols, sameSymbols(card.symbols, entry.symbols)) ??
          card.symbols
      }
      if (card.kind !== 'citizen') {
        card.points = settle('points', card.points, entry.points, card.points === entry.points)
      }
      if (card.kind === 'monster') {
        card.monsterType = settle(
          'type',
          card.monsterType === 'unknown' ? null : card.monsterType,
          entry.monsterType,
          card.monsterType === entry.monsterType
        )
      }
    }
  }

  return {
    card: { ...card, unsure: ALL_FIELDS.filter((field) => unsure.has(field)) },
    inCatalog: entry !== null,
    reasons,
    alternatives,
  }
}

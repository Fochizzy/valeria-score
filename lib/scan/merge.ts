import { nameSimilarity } from '../../supabase/functions/_shared/tableau/names.ts'
import type { CardKind, PhotoReading, TokenKey } from './types.ts'

export const TOKEN_KEYS: readonly TokenKey[] = ['gold', 'magic', 'fight', 'vp']

export type PlacedCard = {
  id: string
  photoIndex: number
  name: string | null
  kind: CardKind
  count: number
}

/** Cards with one name that appear in two photos. */
export type Overlap = {
  id: string
  photos: [number, number]
  /** The shared card names. Several when the photos look like one area. */
  names: string[]
  firstCards: string[]
  secondCards: string[]
  firstCount: number
  secondCount: number
}

export type TokenPile = {
  photoIndex: number
  value: number
  unsure: boolean
}

export const cardId = (photoIndex: number, cardIndex: number) => `p${photoIndex}c${cardIndex}`

const isSame = (a: PlacedCard, b: PlacedCard) =>
  a.kind === b.kind && !!a.name && !!b.name && nameSimilarity(a.name, b.name) >= 0.9

const total = (cards: readonly PlacedCard[]) => cards.reduce((sum, card) => sum + card.count, 0)

/**
 * Finds cards that may have been photographed twice. When most of what two
 * photos hold is the same, that is one question, not one for every card.
 */
export function findOverlaps(cards: readonly PlacedCard[]): Overlap[] {
  const photos = [...new Set(cards.map((card) => card.photoIndex))].sort((a, b) => a - b)
  const overlaps: Overlap[] = []

  for (const [position, first] of photos.entries()) {
    for (const second of photos.slice(position + 1)) {
      const groups: Overlap[] = []
      const inFirst = cards.filter((card) => card.photoIndex === first)
      const inSecond = cards.filter((card) => card.photoIndex === second)
      const used = new Set<string>()

      for (const card of inFirst) {
        if (used.has(card.id)) continue
        const here = inFirst.filter((other) => other === card || isSame(card, other))
        const there = inSecond.filter((other) => isSame(card, other))
        here.forEach((other) => used.add(other.id))
        if (there.length === 0) continue
        groups.push({
          id: `dup:p${first}:p${second}:${card.id}`,
          photos: [first, second],
          names: [card.name!],
          firstCards: here.map(({ id }) => id),
          secondCards: there.map(({ id }) => id),
          firstCount: total(here),
          secondCount: total(there),
        })
      }

      const shared = groups.reduce(
        (sum, group) => sum + Math.min(group.firstCount, group.secondCount),
        0
      )
      if (groups.length < 3 || shared < Math.min(total(inFirst), total(inSecond)) * 0.6) {
        overlaps.push(...groups)
        continue
      }
      overlaps.push({
        id: `dup:p${first}:p${second}:all`,
        photos: [first, second],
        names: groups.flatMap(({ names }) => names),
        firstCards: groups.flatMap(({ firstCards }) => firstCards),
        secondCards: groups.flatMap(({ secondCards }) => secondCards),
        firstCount: groups.reduce((sum, group) => sum + group.firstCount, 0),
        secondCount: groups.reduce((sum, group) => sum + group.secondCount, 0),
      })
    }
  }
  return overlaps
}

export function mergeTokens(readings: readonly PhotoReading[]): Record<TokenKey, TokenPile[]> {
  const piles: Record<TokenKey, TokenPile[]> = { gold: [], magic: [], fight: [], vp: [] }
  readings.forEach(({ tokens }, photoIndex) => {
    for (const key of TOKEN_KEYS) {
      const value = tokens[key]
      if (value === null) continue
      const unsure = !tokens.certain && (!tokens.unsure?.length || tokens.unsure.includes(key))
      piles[key].push({ photoIndex, value, unsure })
    }
  })
  return piles
}

/**
 * All photos of one player's area together. Adding a photo means other cards,
 * so counts add up; what may be the same cards again is listed in `overlaps`.
 */
export function mergeReadings(readings: readonly PhotoReading[]) {
  const cards: PlacedCard[] = readings.flatMap((reading, photoIndex) =>
    reading.cards.map(({ name, kind, count }, cardIndex) => ({
      id: cardId(photoIndex, cardIndex),
      photoIndex,
      name,
      kind,
      count,
    }))
  )
  return {
    cards,
    overlaps: findOverlaps(cards.filter((card) => card.kind !== 'duke')),
    tokens: mergeTokens(readings),
  }
}

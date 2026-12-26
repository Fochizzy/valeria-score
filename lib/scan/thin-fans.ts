import type { CardReading } from './types.ts'

// A count that the shape of the stack makes doubtful. The more cards share a
// short fan, the narrower the strips, and narrow strips are miscounted by
// people and models alike, also when they feel sure.

/** From this many cards on, one more or less no longer shows in the shape. */
const MIN_CARDS = 4
/** Average strip, as a share of the card's side, below which we ask. */
const MIN_STRIP = 0.09
/** Whole cards needed to know how a single card looks in this photo. */
const MIN_SINGLES = 3

const isReference = (card: CardReading) =>
  card.count === 1 && card.box !== null && card.name !== null && card.kind !== 'unknown'

/**
 * Marks the count of fans with very narrow strips as unsure. Everything is
 * compared with single cards in the same photo, so the shape of the photo and
 * the camera angle cancel out; without enough of those nothing is marked.
 */
export function doubtThinFans(cards: readonly CardReading[]): CardReading[] {
  const shapes = cards
    .filter(isReference)
    .map(({ box }) => box!.h / box!.w)
    .sort((a, b) => a - b)
  if (shapes.length < MIN_SINGLES) return [...cards]
  // Covered cards look too short: take a card from the taller part of the list.
  const single = shapes[Math.floor(shapes.length * 0.7)]

  return cards.map((card) => {
    if (card.kind !== 'citizen' || card.count < MIN_CARDS || !card.box) return card
    const shape = card.box.h / card.box.w / single
    const strip = (Math.max(shape, 1 / shape) - 1) / (card.count - 1)
    const known = card.certain ? [] : card.unsure
    // An uncertain card without a list already has everything in doubt.
    if (strip >= MIN_STRIP || !known || known.includes('count')) return card
    return {
      ...card,
      certain: false,
      unsure: [...known, 'count'],
      doubt: card.doubt ?? 'These cards lie very close together.',
    }
  })
}

import { cards as dukes } from '../../data/cards.ts'
import { nameSimilarity } from '../../supabase/functions/_shared/tableau/names.ts'
import type { DukeSuggestion, PhotoReading } from './types.ts'

/**
 * The duke in the photos, to offer to the player. Always ask for a
 * confirmation: the duke decides the whole score. Null when none was seen.
 */
export function detectDuke(readings: readonly PhotoReading[]): DukeSuggestion | null {
  const seen = readings.flatMap((reading, photoIndex) =>
    reading.cards.flatMap((card) => {
      if (card.kind !== 'duke' || !card.name) return []
      const name = card.name
      const [best, second] = dukes
        .map((duke) => ({ duke, score: nameSimilarity(duke.name, name) }))
        .sort((a, b) => b.score - a.score)
      if (best.score < 0.6 || best.score - second.score < 0.1) return []
      return [{ duke: best.duke, score: best.score, card, photoIndex }]
    })
  )
  if (seen.length === 0) return null

  const best = seen.reduce((a, b) => (b.score > a.score ? b : a))
  return {
    slug: best.duke.slug,
    name: best.duke.name,
    certain:
      best.score >= 0.85 &&
      best.card.certain &&
      seen.every(({ duke }) => duke.slug === best.duke.slug),
    photoIndex: best.photoIndex,
    box: best.card.box,
  }
}

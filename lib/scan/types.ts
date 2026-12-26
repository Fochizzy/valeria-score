import type { StatKey } from '../../data/cards.ts'
import type {
  CardKind,
  CardReading,
  MonsterType,
  PhotoReading,
  SymbolCounts,
} from '../../supabase/functions/_shared/tableau/types.ts'
import type { ScoreInputs } from '../scoring.ts'

export type {
  CardKind,
  CardReading,
  CatalogCard,
  DoubtField,
  MonsterType,
  PhotoReading,
  SymbolCounts,
  TokenKey,
  TokenReading,
} from '../../supabase/functions/_shared/tableau/types.ts'

/**
 * 'sure': fill in and show. 'check': there is a value, but an open check can
 * change it. 'missing': nothing was read; the input holds 0 only as a
 * placeholder, so show it as empty.
 */
export type FieldStatus = 'sure' | 'check' | 'missing'

export type Box = NonNullable<CardReading['box']>

export type CheckKind =
  | 'photo' // the whole photo is hard to read
  | 'kind' // citizen, monster, domain, or not the player's
  | 'count'
  | 'symbols'
  | 'points'
  | 'type' // monster type
  | 'token' // a resource or VP token count
  | 'duplicate' // the same cards may be in two photos
  | 'starter' // do starting cards count as citizens?
  | 'none' // no card of this kind in any photo: is that right?

export type CheckOption = {
  id: string
  /** Button text. */
  label: string
  /** Set when the UI should open the camera; answering with it changes nothing. */
  action?: 'retake' | 'addPhoto'
}

/** One question the player answers with one tap. */
export type Check = {
  /** Stable while its photo stays the same. */
  id: string
  kind: CheckKind
  /** Short question, such as "How many Cleric cards?" */
  title: string
  /** Why it is asked, in plain words. */
  reason: string
  /** Null when the check is not about one photo. */
  photoIndex: number | null
  box: Box | null
  options: CheckOption[]
  /** The option that matches the value in `inputs` now. Null: no value was read. */
  suggestedOptionId: string | null
  /** True when any whole number is a valid answer: also offer a stepper. */
  allowNumber: boolean
  /** The number in use now, to start the stepper; null when none was read. */
  currentNumber: number | null
  /** The fields this answer can change. */
  affects: StatKey[]
}

export type CheckAnswer = { optionId: string } | { value: number }

/** A card as used in the sum, after the catalog and the answers. */
export type ResolvedCard = {
  id: string
  photoIndex: number
  name: string | null
  kind: Exclude<CardKind, 'duke'>
  count: number
  symbols: SymbolCounts
  points: number | null
  monsterType: MonsterType | null
  box: Box | null
  /** True when the name matched a catalog card. */
  inCatalog: boolean
  /** A starting Peasant or Knight: no symbol, and maybe not a citizen. */
  starter: boolean
  /** True while a check about this card is open. */
  open: boolean
  /** True when the player said these cards are already counted elsewhere. */
  excluded: boolean
}

export type ScoreSuggestion = {
  dukeSlug: string
  /** Fields the duke does not score stay 0 and have no entry in `fields`. */
  inputs: ScoreInputs
  fields: Partial<Record<StatKey, FieldStatus>>
  /** Open questions, most useful first. Empty: everything is settled. */
  checks: Check[]
  cards: ResolvedCard[]
  /** Card totals, for a glance: "12 citizens, 5 monsters, 3 domains". */
  counts: { citizens: number; monsters: number; domains: number }
  readings: PhotoReading[]
  /** Answers so far, by check id. The suggestion is plain JSON: safe to store. */
  answers: Record<string, CheckAnswer>
}

export type DukeSuggestion = {
  slug: string
  name: string
  /** Even a certain one is a suggestion: ask the player to confirm. */
  certain: boolean
  photoIndex: number
  box: Box | null
}

export type ScanPhoto = {
  /** Base64 without the data: prefix. */
  base64: string
  mediaType: 'image/jpeg' | 'image/png' | 'image/webp'
}

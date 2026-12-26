// The contract between the photo reader (edge function), the app and the
// preview page. Pure TypeScript: no Deno, React Native or Supabase imports.

export type CardKind = 'citizen' | 'monster' | 'domain' | 'duke' | 'unknown'

/**
 * 'lieutenant' is the app's name for the printed Titan icon. No duke scores
 * 'warden' or 'unknown' (another type, or not readable) as a type.
 */
export type MonsterType = 'minion' | 'beast' | 'lieutenant' | 'boss' | 'warden' | 'unknown'

/** The four role symbols on citizens and domains, by the app's stat keys. */
export type SymbolCounts = {
  hammer: number // Worker
  helmet: number // Soldier
  key: number // Shadow
  holy: number // Holy
}

/** The parts of a card reading that can be in doubt, one by one. */
export type DoubtField = 'kind' | 'name' | 'count' | 'symbols' | 'points' | 'type'

/** One stack or loose card as the model reported it. */
export type CardReading = {
  /** Name as printed, or the closest catalog name. Null when unreadable. */
  name: string | null
  kind: CardKind
  /** How many copies are visible in this stack. */
  count: number
  /** Symbols printed on ONE copy, as seen in the photo. */
  symbols: SymbolCounts
  /** Points printed on ONE copy (monster or domain), null when unreadable. */
  points: number | null
  monsterType: MonsterType | null
  /** False when the model was not sure of the name, count or symbols. */
  certain: boolean
  /** Short plain-language reason, shown to the player when not certain. */
  doubt: string | null
  /** Rough position in the photo, 0..1, for highlighting. */
  box: { x: number; y: number; w: number; h: number } | null
  /**
   * What exactly is in doubt. When absent on an uncertain card, treat every
   * part as in doubt. Always empty on a certain card.
   */
  unsure?: DoubtField[]
  /** Other counts a second look gave; offered as one-tap answers. */
  countAlternatives?: number[]
}

export type TokenKey = 'gold' | 'magic' | 'fight' | 'vp'

export type TokenReading = {
  /** Null when no such token is in the photo. */
  gold: number | null
  magic: number | null
  fight: number | null
  vp: number | null
  certain: boolean
  doubt: string | null
  /** Which tokens are in doubt; absent on an uncertain reading means all. */
  unsure?: TokenKey[]
  /** Position of each token pile, 0..1, when known. */
  boxes?: Partial<Record<TokenKey, CardReading['box']>>
}

export type PhotoReading = {
  cards: CardReading[]
  tokens: TokenReading
  /** Set when the photo as a whole is unusable (blur, dark, not the game). */
  problem: string | null
}

export type CatalogCard = {
  name: string
  kind: 'citizen' | 'monster' | 'domain'
  symbols: SymbolCounts
  points: number | null
  monsterType: MonsterType | null
  /** Where the values came from; never empty. */
  source: string
  /** True only when two independent sources agree. */
  verified: boolean
}

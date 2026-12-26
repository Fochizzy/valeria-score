import type { DukeCard, StatKey } from '../data/cards'

export type ScoreInputs = Record<StatKey, number>

const RESOURCE_DIVISION_KEYS: StatKey[] = ['gold', 'fight', 'magic']
const DIVISION_KEYS = new Set<StatKey>(RESOURCE_DIVISION_KEYS)

export const createEmptyInputs = (): ScoreInputs => ({
  gold: 0,
  magic: 0,
  fight: 0,
  vp: 0,
  hammer: 0,
  helmet: 0,
  key: 0,
  holy: 0,
  citizenCount: 0,
  monstersCount: 0,
  monsterPoints: 0,
  bossCount: 0,
  lieutenantCount: 0,
  beastCount: 0,
  minionCount: 0,
  domainCount: 0,
  domainPoints: 0,
})

export function normalizeScoreInputs(
  payload: Partial<Record<StatKey, number>> | null | undefined
): ScoreInputs {
  return {
    gold: Number(payload?.gold ?? 0),
    magic: Number(payload?.magic ?? 0),
    fight: Number(payload?.fight ?? 0),
    vp: Number(payload?.vp ?? 0),
    hammer: Number(payload?.hammer ?? 0),
    helmet: Number(payload?.helmet ?? 0),
    key: Number(payload?.key ?? 0),
    holy: Number(payload?.holy ?? 0),
    citizenCount: Number(payload?.citizenCount ?? 0),
    monstersCount: Number(payload?.monstersCount ?? 0),
    monsterPoints: Number(payload?.monsterPoints ?? 0),
    bossCount: Number(payload?.bossCount ?? 0),
    lieutenantCount: Number(payload?.lieutenantCount ?? 0),
    beastCount: Number(payload?.beastCount ?? 0),
    minionCount: Number(payload?.minionCount ?? 0),
    domainCount: Number(payload?.domainCount ?? 0),
    domainPoints: Number(payload?.domainPoints ?? 0),
  }
}

export const isDivisionRule = (key: StatKey) => DIVISION_KEYS.has(key)

export type ResourceGroup = { divisor: number; keys: StatKey[] }

/**
 * The resources a duke scores, grouped by divisor. Each group is added
 * together, then divided and rounded down once. Most dukes have one group;
 * Tsoukalos has two (gold ÷ 1, fight and mana ÷ 2).
 */
export function getResourceGroups(card: DukeCard): ResourceGroup[] {
  const groups: ResourceGroup[] = []

  RESOURCE_DIVISION_KEYS.forEach((key) => {
    const divisor = card.multipliers[key] ?? 0
    if (divisor <= 0) return

    const group = groups.find((item) => item.divisor === divisor)
    if (group) group.keys.push(key)
    else groups.push({ divisor, keys: [key] })
  })

  return groups
}

/**
 * The first resource divisor of a duke. A duke can have more than one: use
 * getResourceGroups to score or to describe the rule.
 */
export function getResourceModifier(card: DukeCard) {
  return getResourceGroups(card)[0]?.divisor ?? 0
}

export function calculateCombinedResourceTotal(
  card: DukeCard,
  inputs: ScoreInputs
) {
  return getResourceGroups(card).reduce((total, { divisor, keys }) => {
    const input = keys.reduce(
      (sum, key) => sum + Math.max(0, inputs[key] ?? 0),
      0
    )
    return total + Math.floor(input / divisor)
  }, 0)
}

function calculateResourceLineTotals(card: DukeCard, inputs: ScoreInputs) {
  const totals = new Map<StatKey, number>()

  getResourceGroups(card).forEach(({ divisor, keys }) => {
    let runningInput = 0

    keys.forEach((key) => {
      const previousTotal = Math.floor(runningInput / divisor)
      runningInput += Math.max(0, inputs[key] ?? 0)
      totals.set(key, Math.floor(runningInput / divisor) - previousTotal)
    })
  })

  return totals
}

export function calculateLineTotal(
  key: StatKey,
  multiplier: number,
  input: number
) {
  if (multiplier <= 0 || input <= 0) return 0
  if (isDivisionRule(key)) return Math.floor(input / multiplier)
  return input * multiplier
}

export function calculateLineItems(card: DukeCard, inputs: ScoreInputs) {
  const resourceLineTotals = calculateResourceLineTotals(card, inputs)

  return Object.entries(card.multipliers).map(([key, multiplier]) => {
    const typedKey = key as StatKey
    const input = inputs[typedKey] ?? 0

    return {
      key: typedKey,
      multiplier,
      input,
      total: isDivisionRule(typedKey)
        ? resourceLineTotals.get(typedKey) ?? 0
        : calculateLineTotal(typedKey, multiplier, input),
      isDivision: isDivisionRule(typedKey),
    }
  })
}

export function calculateTotalScore(card: DukeCard, inputs: ScoreInputs) {
  const nonResourceTotal = Object.entries(card.multipliers).reduce(
    (sum, [key, multiplier]) => {
      const typedKey = key as StatKey
      if (isDivisionRule(typedKey)) return sum

      return sum + calculateLineTotal(
        typedKey,
        multiplier,
        inputs[typedKey] ?? 0
      )
    },
    0
  )

  return calculateCombinedResourceTotal(card, inputs) + nonResourceTotal
}

export function getRuleText(key: StatKey, multiplier: number) {
  if (multiplier <= 0) return 'Does not score'
  if (isDivisionRule(key) && multiplier > 1) return `÷ ${multiplier}`
  return `× ${multiplier}`
}

export function hasAnyInput(inputs: ScoreInputs) {
  return Object.values(inputs).some((value) => value > 0)
}

export function getVisibleKeys(card: DukeCard) {
  return (Object.keys(card.multipliers) as StatKey[]).filter(
    (key) => (card.multipliers[key] ?? 0) > 0
  )
}

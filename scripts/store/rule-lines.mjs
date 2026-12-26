import { getResourceGroups } from '../../lib/scoring.ts'

/** What each input is called on an art-free duke tile. */
const RULE_LABELS = {
  hammer: 'worker symbol',
  helmet: 'soldier symbol',
  key: 'shadow symbol',
  holy: 'holy symbol',
  citizenCount: 'citizen',
  monstersCount: 'monster',
  bossCount: 'boss',
  lieutenantCount: 'lieutenant',
  beastCount: 'beast',
  minionCount: 'minion',
  domainCount: 'domain',
}

const RESOURCE_LABELS = { gold: 'gold', magic: 'mana', fight: 'fight' }

/**
 * A duke's scoring rule in our own words, taken from data/cards.ts. Victory
 * points and card points count for every duke, so tiles leave them out.
 */
export function describeRule(card) {
  const lines = Object.entries(RULE_LABELS)
    .filter(([key]) => (card.multipliers[key] ?? 0) > 0)
    .map(([key, label]) => `${card.multipliers[key]} per ${label}`)

  for (const { divisor, keys } of getResourceGroups(card)) {
    const what = keys.length === 3 ? 'resources' : keys.map((key) => RESOURCE_LABELS[key]).join(' + ')
    lines.push(`1 per ${divisor > 1 ? `${divisor} ` : ''}${what}`)
  }

  return lines
}

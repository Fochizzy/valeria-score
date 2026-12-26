import type { DukeCard, StatKey } from '../data/cards.ts'
import { getResourceGroups } from './scoring.ts'

const UNIT_NAMES: Record<StatKey, string> = {
  gold: 'gold',
  fight: 'fight',
  magic: 'mana',
  vp: 'victory point',
  hammer: 'Worker symbol',
  helmet: 'Soldier symbol',
  key: 'Shadow symbol',
  holy: 'Holy symbol',
  citizenCount: 'citizen',
  monstersCount: 'monster',
  bossCount: 'Boss',
  lieutenantCount: 'Titan',
  beastCount: 'Beast',
  minionCount: 'Minion',
  domainCount: 'domain',
  monsterPoints: 'point on monsters',
  domainPoints: 'point on domains',
}

export const joinResourceNames = (keys: StatKey[]) =>
  keys.map((key) => UNIT_NAMES[key]).join(' + ')

/**
 * What makes this duke's score different, from the app's own rules. Some duke
 * pictures print a wrong rule (docs/duke-scoring-check.md), so any place that
 * shows a picture shows this next to it. Printed points count for every duke
 * and are left out.
 */
export function describeDukeScoring(duke: DukeCard): string {
  const resources = getResourceGroups(duke).map(
    ({ divisor, keys }) => `1 per ${divisor > 1 ? `${divisor} ` : ''}${joinResourceNames(keys)}`
  )
  const cards = (Object.keys(duke.multipliers) as StatKey[])
    .filter(
      (key) =>
        duke.multipliers[key] > 0 &&
        !['gold', 'magic', 'fight', 'vp', 'monsterPoints', 'domainPoints'].includes(key)
    )
    .map((key) => `${duke.multipliers[key]} per ${UNIT_NAMES[key]}`)

  return [...cards, ...resources].join(', ')
}

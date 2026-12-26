import assert from 'node:assert/strict'
import test from 'node:test'

import { cards } from '../data/cards.ts'
import {
  calculateLineItems,
  calculateTotalScore,
  createEmptyInputs,
  getResourceGroups,
  getRuleText,
  getResourceModifier,
} from './scoring.ts'
import { computeGameCategoryBreakdown } from './score-category-breakdown.ts'

const resourceDuke = {
  name: 'Resource Duke',
  slug: 'resource_duke',
  image: null,
  multipliers: {
    gold: 3,
    magic: 3,
    fight: 3,
    vp: 1,
    hammer: 2,
    helmet: 0,
    key: 0,
    holy: 0,
    citizenCount: 0,
    monstersCount: 0,
    monsterPoints: 1,
    bossCount: 0,
    lieutenantCount: 0,
    beastCount: 0,
    minionCount: 0,
    domainCount: 0,
    domainPoints: 1,
  },
}

test('calculateTotalScore divides combined gold fight and mana by the duke modifier rounded down', () => {
  const inputs = {
    ...createEmptyInputs(),
    gold: 2,
    fight: 2,
    magic: 2,
    vp: 5,
    hammer: 1,
  }

  assert.equal(calculateTotalScore(resourceDuke, inputs), 9)
})

test('calculateLineItems resource subtotals add up to the combined rounded resource score', () => {
  const inputs = {
    ...createEmptyInputs(),
    gold: 2,
    fight: 2,
    magic: 2,
    vp: 5,
    hammer: 1,
  }

  const lineItems = calculateLineItems(resourceDuke, inputs)
  const lineTotal = lineItems.reduce((sum, item) => sum + item.total, 0)

  assert.equal(lineTotal, calculateTotalScore(resourceDuke, inputs))
})

test('Mulholland the Brave scores 2 points per citizen', () => {
  const mulholland = cards.find(
    (card) => card.slug === 'mulholland_the_brave'
  )

  assert.ok(mulholland, 'Expected Mulholland the Brave to exist in duke data.')

  const inputs = {
    ...createEmptyInputs(),
    citizenCount: 3,
    vp: 4,
  }

  const citizenLine = calculateLineItems(mulholland, inputs).find(
    (item) => item.key === 'citizenCount'
  )

  assert.equal(citizenLine?.multiplier, 2)
  assert.equal(citizenLine?.total, 6)
  assert.equal(calculateTotalScore(mulholland, inputs), 10)
})

test('Cornelius the Dreamer scores 3 points per domain', () => {
  const cornelius = cards.find(
    (card) => card.slug === 'cornelius_the_dreamer'
  )

  assert.ok(cornelius, 'Expected Cornelius the Dreamer to exist in duke data.')

  const inputs = {
    ...createEmptyInputs(),
    domainCount: 4,
    domainPoints: 2,
    vp: 5,
  }

  const domainLine = calculateLineItems(cornelius, inputs).find(
    (item) => item.key === 'domainCount'
  )

  assert.equal(domainLine?.multiplier, 3)
  assert.equal(domainLine?.total, 12)
  assert.equal(calculateTotalScore(cornelius, inputs), 19)
})

// The formula used while every duke had a single resource divisor.
function oldLineTotals(card, inputs) {
  const keys = ['gold', 'fight', 'magic']
  const divisor = keys.map((key) => card.multipliers[key]).find((value) => value > 0) ?? 0
  let running = 0
  return Object.fromEntries(
    Object.entries(card.multipliers).map(([key, multiplier]) => {
      if (keys.includes(key)) return [key, 0]
      return [key, multiplier > 0 && inputs[key] > 0 ? inputs[key] * multiplier : 0]
    }).concat(
      keys.map((key) => {
        if (divisor <= 0 || card.multipliers[key] <= 0) return [key, 0]
        const before = Math.floor(running / divisor)
        running += Math.max(0, inputs[key])
        return [key, Math.floor(running / divisor) - before]
      })
    )
  )
}

const TWO_DIVISOR_DUKE = 'tsoukalos_the_conspirator'

test('every single-divisor duke scores exactly as with the old formula', () => {
  const originals = cards.filter((card) => card.slug !== TWO_DIVISOR_DUKE)
  assert.equal(originals.length, 24)

  let seed = 1
  const random = (max) => {
    seed = (seed * 48271) % 2147483647
    return seed % max
  }

  for (const card of originals) {
    assert.equal(getResourceGroups(card).length, 1, card.slug)

    for (let round = 0; round < 500; round += 1) {
      const max = [4, 30, 1000][round % 3]
      const inputs = createEmptyInputs()
      // A few negatives: they must keep counting as zero.
      for (const key of Object.keys(inputs)) inputs[key] = random(max + 2) - 2

      const expected = oldLineTotals(card, inputs)
      const total = Object.values(expected).reduce((sum, value) => sum + value, 0)
      const label = `${card.slug} ${JSON.stringify(inputs)}`

      assert.equal(calculateTotalScore(card, inputs), total, label)
      assert.equal(computeGameCategoryBreakdown(card, inputs).total, total, label)
      assert.deepEqual(
        Object.fromEntries(calculateLineItems(card, inputs).map((item) => [item.key, item.total])),
        expected,
        label
      )
    }
  }
})

test('Tsoukalos scores gold alone, and mana and fight together', () => {
  const tsoukalos = cards.find((card) => card.slug === TWO_DIVISOR_DUKE)
  assert.ok(tsoukalos)
  assert.deepEqual(getResourceGroups(tsoukalos), [
    { divisor: 1, keys: ['gold'] },
    { divisor: 2, keys: ['fight', 'magic'] },
  ])
  assert.equal(getResourceModifier(tsoukalos), 1)
  assert.equal(getRuleText('gold', 1), '× 1')
  assert.equal(getRuleText('fight', 2), '÷ 2')

  const score = (values) => calculateTotalScore(tsoukalos, { ...createEmptyInputs(), ...values })
  assert.equal(score({ gold: 5 }), 5)
  assert.equal(score({ magic: 1 }), 0)
  assert.equal(score({ magic: 1, fight: 1 }), 1)
  assert.equal(score({ magic: 3, fight: 4 }), 3)
  assert.equal(score({ domainCount: 4 }), 8)
  assert.equal(score({ vp: 6, monsterPoints: 7, domainPoints: 8 }), 21)
  assert.equal(score({ monstersCount: 3, citizenCount: 9, hammer: 2 }), 0)

  const inputs = { ...createEmptyInputs(), gold: 5, magic: 3, fight: 3, domainCount: 2, vp: 4 }
  const items = calculateLineItems(tsoukalos, inputs)
  assert.equal(calculateTotalScore(tsoukalos, inputs), 16)
  assert.equal(items.reduce((sum, item) => sum + item.total, 0), 16)
  assert.equal(computeGameCategoryBreakdown(tsoukalos, inputs).resources, 8)
})

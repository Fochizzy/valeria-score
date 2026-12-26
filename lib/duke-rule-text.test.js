import assert from 'node:assert/strict'
import test from 'node:test'
import { cards } from '../data/cards.ts'
import { describeDukeScoring } from './duke-rule-text.ts'

const describe = (slug) => describeDukeScoring(cards.find((card) => card.slug === slug))

test('describes the rule from the data, not the picture', () => {
  assert.equal(
    describe('isabella_the_righteous'),
    '1 per Soldier symbol, 2 per Holy symbol, 1 per 3 gold + fight + mana'
  )
})

test('describes each resource group of a duke with two divisors', () => {
  assert.equal(
    describe('tsoukalos_the_conspirator'),
    '2 per domain, 1 per gold, 1 per 2 fight + mana'
  )
})

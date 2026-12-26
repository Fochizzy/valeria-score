import assert from 'node:assert/strict'
import test from 'node:test'

import { cards } from '../data/cards.ts'
import { filterDukesByQuery, getMatchedDukeAlias } from './duke-search.ts'

const dukes = [
  { slug: 'aguilar_the_gilded_knight', name: 'Aguilar the Gilded Knight' },
  { slug: 'cornelius_the_dreamer', name: 'Cornelius the Dreamer' },
  { slug: 'reese_the_firebrand', name: 'Reese the Firebrand' },
]

test('filterDukesByQuery returns all dukes for a blank query', () => {
  assert.deepEqual(filterDukesByQuery(dukes, '   '), dukes)
})

test('filterDukesByQuery matches duke names case-insensitively', () => {
  assert.deepEqual(filterDukesByQuery(dukes, 'dream'), [
    { slug: 'cornelius_the_dreamer', name: 'Cornelius the Dreamer' },
  ])
})

test('filterDukesByQuery keeps the original order of matching dukes', () => {
  assert.deepEqual(filterDukesByQuery(dukes, 'the'), dukes)
})

test('every alternate duke and printed spelling finds the duke it scores like', () => {
  const twins = {
    'ho-kai': 'aguilar_the_gilded_knight',
    hokai: 'aguilar_the_gilded_knight',
    'jarl lants': 'drakkenstrike',
    'maria the fortunate': 'gurika_the_guardian',
    'lady anima': 'pascal_the_gray_hunter',
    'Zak’ri': 'sir_roberts_of_stoneblood',
    rhado: 'waybright_the_wise',
    gurira: 'gurika_the_guardian',
    Elisium: 'elysium_the_allsmith',
    gurika: 'gurika_the_guardian',
    Elysium: 'elysium_the_allsmith',
  }

  for (const [query, slug] of Object.entries(twins)) {
    assert.deepEqual(filterDukesByQuery(cards, query).map((duke) => duke.slug), [slug], query)
  }
})

test('getMatchedDukeAlias names the alternate only when the own name does not match', () => {
  const aguilar = dukes[0]
  assert.equal(getMatchedDukeAlias(aguilar, 'kai'), 'Ho-Kai the Collector')
  assert.equal(getMatchedDukeAlias(aguilar, 'aguilar'), null)
  assert.equal(getMatchedDukeAlias(aguilar, 'the'), null)
  assert.equal(getMatchedDukeAlias(aguilar, ''), null)
})

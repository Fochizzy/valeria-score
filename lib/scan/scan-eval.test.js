import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { checkLabels, comparePhoto, summarize, wilson } from '../../scripts/scan-eval/score.mjs'
import { validateReading } from '../../supabase/functions/_shared/tableau/validate.ts'
import { SIZE, tableOutput } from './fixtures.js'

const LABEL = {
  file: 'a.jpg',
  cards: [
    { kind: 'citizen', name: 'Cleric', count: 4 },
    { kind: 'citizen', name: 'Rogue', count: 2 },
    { kind: 'citizen', name: 'Peasant', count: 1, starter: true },
    { kind: 'citizen', name: 'Peasant', count: 2 },
    { kind: 'citizen', name: 'Knight', count: 1, starter: true },
    { kind: 'citizen', name: 'Knight', count: 5 },
    { kind: 'monster', name: 'Goblin King', count: 1 },
    { kind: 'monster', name: 'Goblin Bomber', count: 1 },
    { kind: 'domain', name: 'Foxgrove Palisade', count: 1 },
    { kind: 'domain', name: 'Halfpenny Hill', count: 1 },
  ],
  tokens: { gold: 5, magic: 2, fight: 0, vp: 7 },
}
const compare = (change = () => {}) => {
  const output = tableOutput()
  change(output)
  return comparePhoto(LABEL, validateReading(output, SIZE))
}

test('a right reading scores 100%', () => {
  const results = compare()
  assert.equal(results.length, 14)
  assert.ok(results.every(({ right }) => right))
})

test('wrong, missed and invented cards are errors; only unmarked ones are silent', () => {
  const silent = (change) =>
    compare(change).filter(({ right }) => !right).map((each) => each.silent)
  assert.deepEqual(silent((o) => (o.cards[0].count = 3)), [true])
  assert.deepEqual(silent((o) => Object.assign(o.cards[0], { count: 3, unsure: ['count'] })), [false])
  assert.deepEqual(silent((o) => o.cards.splice(0, 1)), [true])
  assert.deepEqual(silent((o) => o.cards.push({ ...o.cards[6], name: 'Death Knight' })), [true])
  assert.deepEqual(
    silent((o) => {
      o.problem = 'Dark'
      o.cards.splice(0, 1)
    }),
    [false]
  )
  assert.deepEqual(silent((o) => (o.tokens[0].total = 6)), [true])
  assert.deepEqual(silent((o) => o.tokens.splice(0, 1)), [false], 'the app asks for this token')
})

test('a stack split in two still counts as one name', () => {
  const results = compare((o) => {
    o.cards[0].count = 1
    o.cards.push({ ...o.cards[0], box: [700, 0, 800, 100], count: 3 })
  })
  assert.ok(results.every(({ right }) => right))
})

test('an unreadable name with the right count is right', () => {
  assert.ok(compare((o) => (o.cards[0].name = null)).every(({ right }) => right))
})

test('the summary counts by kind', () => {
  const { cards, kinds } = summarize(compare((o) => (o.cards[0].count = 3)))
  assert.deepEqual([cards.total, cards.right, cards.wrong, cards.silent], [10, 9, 1, 1])
  assert.equal(kinds.token.right, 4)
})

test('the Wilson interval matches known values', () => {
  const [low, high] = wilson(98, 100)
  assert.ok(Math.abs(low - 0.93) < 0.001 && Math.abs(high - 0.9945) < 0.001, `${low} ${high}`)
  assert.deepEqual(wilson(0, 0), [0, 1])
})

test('the template is valid and bad labels are named', async () => {
  const template = await readFile(
    new URL('../../scripts/scan-eval/labels.template.json', import.meta.url),
    'utf8'
  )
  assert.equal(checkLabels(JSON.parse(template)).length, 1)
  const card = { kind: 'citizen', name: 'Cleric', count: 1 }
  const bad = (photo) => () => checkLabels({ photos: [{ file: 'a.jpg', cards: [], ...photo }] })
  assert.throws(bad({ cards: [{ ...card, count: 0 }] }), /count/)
  assert.throws(bad({ cards: [{ ...card, kind: 'duke' }] }), /kind/)
  assert.throws(bad({ cards: [card, card] }), /one entry/)
  assert.throws(bad({ tokens: { gold: 'many' } }), /gold/)
  assert.throws(() => checkLabels({}), /photos/)
})

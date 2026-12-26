import assert from 'node:assert/strict'
import test from 'node:test'
import { cards } from '../../data/cards.ts'
import { buildScanReview } from './review.ts'

const duke = cards.find((card) => card.slug === 'mulholland_the_brave')
const tokens = { gold: 4, fight: 2, magic: 3, vp: 5 }

function suggestion(changes = {}) {
  return {
    inputs: { citizenCount: 9, monsterPoints: 12, domainPoints: 8, ...changes.inputs },
    fields: { citizenCount: 'sure', monsterPoints: 'sure', domainPoints: 'sure', ...changes.fields },
    checks: changes.checks ?? [],
  }
}

const check = (changes) => ({
  id: 'c',
  kind: 'count',
  suggestedOptionId: 'a',
  affects: ['citizenCount'],
  ...changes,
})

const review = (input) =>
  buildScanReview({
    duke,
    dukeConfirmed: false,
    detectedDuke: null,
    suggestion: suggestion(),
    entered: {},
    ...input,
  })

test('tokens that were not in the photo are asked for before saving', () => {
  const first = review({})
  assert.deepEqual(first.step, { type: 'number', key: 'gold' })
  assert.deepEqual(first.missing, ['gold', 'fight', 'magic', 'vp'])
  const done = review({ entered: tokens })
  assert.deepEqual(done.step, { type: 'save' })
  assert.equal(done.total, 2 + 5 + 18 + 12 + 8)
})

test('an open check blocks saving until it is answered or overruled', () => {
  const open = suggestion({ fields: { citizenCount: 'check' }, checks: [check()] })
  const asked = review({ suggestion: open, entered: tokens })
  assert.equal(asked.step.type, 'check')
  assert.deepEqual(asked.unsettled, ['citizenCount'])
  assert.equal(review({ suggestion: open, entered: { ...tokens, citizenCount: 7 } }).step.type, 'save')
})

test('an uncertain field without any check is still asked for', () => {
  const open = suggestion({ fields: { citizenCount: 'check' } })
  assert.deepEqual(review({ suggestion: open, entered: tokens }).step, {
    type: 'number',
    key: 'citizenCount',
  })
})

test('a token nobody read is a number to enter, not a question', () => {
  const open = suggestion({
    checks: [check({ kind: 'token', suggestedOptionId: null, affects: ['gold'] })],
  })
  assert.deepEqual(review({ suggestion: open }).step, { type: 'number', key: 'gold' })
})

test('a different duke in the photo is asked about once', () => {
  const detectedDuke = { slug: 'drakkenstrike', certain: true }
  assert.equal(review({ detectedDuke, entered: tokens }).step.type, 'duke')
  assert.equal(review({ detectedDuke, dukeConfirmed: true, entered: tokens }).step.type, 'save')
})

test('without a duke or a reading nothing can be saved', () => {
  const empty = review({ duke: null, suggestion: null })
  assert.equal(empty.step.type, 'duke')
  assert.equal(empty.total, 0)
  assert.deepEqual(empty.unsettled, ['gold', 'fight', 'magic', 'vp'])
})

test('only likely answers can be accepted together', () => {
  const three = (last) =>
    review({
      suggestion: suggestion({
        checks: [check(), check({ id: 'd' }), check({ id: 'e', ...last })],
      }),
    })
  assert.equal(three({}).canAcceptAll, true)
  assert.equal(three({ suggestedOptionId: null }).canAcceptAll, false)
})

test('while a photo is being read only the tokens are asked for, and nothing is saved', () => {
  const waiting = { suggestion: null, isWaiting: true }
  assert.deepEqual(review({ ...waiting, duke: null }).step, { type: 'number', key: 'gold' })
  assert.deepEqual(review({ ...waiting, entered: tokens }).step, { type: 'wait' })
  assert.deepEqual(review({ suggestion: suggestion(), isWaiting: true, entered: tokens }).step, {
    type: 'wait',
  })
})

test('typing everything never waits for the photo', () => {
  const typing = { suggestion: null, isWaiting: true, isTyping: true }
  assert.deepEqual(review({ ...typing, entered: tokens }).step.type, 'number')
  const all = { ...tokens, citizenCount: 9, monsterPoints: 12, domainPoints: 8 }
  assert.deepEqual(review({ ...typing, entered: all }).step, { type: 'save' })
})

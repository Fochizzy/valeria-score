import assert from 'node:assert/strict'
import test from 'node:test'
import { readImageInfo, visionSize } from '../../supabase/functions/_shared/tableau/image.ts'
import { buildReadRequest, buildSystemPrompt } from '../../supabase/functions/_shared/tableau/prompt.ts'
import { readPhoto, UnusableOutputError } from '../../supabase/functions/_shared/tableau/read-photo.ts'
import { reconcileReadings } from '../../supabase/functions/_shared/tableau/reconcile.ts'
import { validateReading } from '../../supabase/functions/_shared/tableau/validate.ts'
import { modelCard, none, SIZE, tableOutput } from './fixtures.js'

const read = (output) => validateReading(output, SIZE)
const only = (card) => read({ problem: null, tokens: [], cards: [card] }).cards[0]

test('a clean output passes unchanged and certain', () => {
  const reading = read(tableOutput())
  assert.equal(reading.problem, null)
  assert.equal(reading.cards.length, 11)
  assert.ok(reading.cards.every((card) => card.certain && card.doubt === null))
  assert.deepEqual(reading.cards[0].symbols, { hammer: 0, helmet: 0, key: 0, holy: 1 })
  assert.deepEqual(reading.cards[6].box, { x: 0, y: 0.4, w: 0.1, h: 0.28 })
  assert.equal(reading.tokens.gold, 5)
  assert.equal(reading.tokens.fight, 0)
  assert.equal(reading.tokens.certain, true)
})

test('Titan is the lieutenant of the app; Warden stays its own type', () => {
  const type = (monster_type) => only(modelCard('monster', 'X', 1, { points: 1, monster_type })).monsterType
  assert.equal(type('titan'), 'lieutenant')
  assert.equal(type('warden'), 'warden')
})

test('malformed cards stay, as doubts', () => {
  const bad = [
    null,
    'a card',
    {},
    { ...modelCard('citizen', 'Cleric', 1), count: 'three' },
    { ...modelCard('citizen', 'Cleric', -1) },
    { ...modelCard('citizen', 'Cleric', 2.5) },
    { ...modelCard('citizen', 'Cleric', 500) },
    { ...modelCard('dragon', 'Cleric', 1) },
    { ...modelCard('monster', 'Goblin', 1), points: '1', monster_type: 'minion' },
    { ...modelCard('monster', 'Goblin', 1), points: 1, monster_type: 'boss!' },
    { ...modelCard('citizen', 'Cleric', 1), symbols: null },
    { ...modelCard('citizen', 'Cleric', 1), symbols: { ...none, holy: 9 } },
    { ...modelCard('citizen', 'Cleric', 1), unsure: undefined },
  ]
  for (const card of bad) {
    const result = only(card)
    assert.equal(result.certain, false, JSON.stringify(card))
    assert.ok(result.unsure.length > 0 && result.doubt)
    assert.ok(Number.isInteger(result.count) && result.count > 0)
  }
})

test('a hired citizen or a domain without a symbol is a doubt, a starting card is not', () => {
  assert.deepEqual(only(modelCard('citizen', 'Cleric', 1)).unsure, ['symbols'])
  assert.deepEqual(only(modelCard('domain', 'X', 1, { points: 2 })).unsure, ['symbols'])
  assert.equal(only(modelCard('citizen', 'Peasant', 1)).certain, true)
})

test('an unusable output becomes a photo to take again', () => {
  for (const output of [null, [], 'text', {}, { cards: 'none' }]) {
    assert.match(read(output).problem, /again/)
  }
  assert.match(read({ ...tableOutput(), problem: 7 }).problem, /again/)
})

test('text for the player is cut and cleaned', () => {
  const card = only(
    modelCard('citizen', 'Cle\u202eric\n', 1, { unsure: ['count'], doubt: `a\u0000${'b'.repeat(400)}` })
  )
  assert.equal(card.name, 'Cle ric')
  assert.ok(card.doubt.length <= 120)
})

test('tokens: absent is null, malformed is a doubt, two piles add up as a doubt', () => {
  const tokens = (list) => read({ problem: null, cards: [], tokens: list }).tokens
  const pile = (kind, total, unsure = false) => ({ box: [], kind, total, unsure, doubt: null })
  assert.equal(tokens([]).gold, null)
  assert.equal(tokens([]).certain, true)
  assert.equal(tokens(undefined).certain, false)
  assert.deepEqual(tokens([pile('gems', 3)]).unsure, ['gold', 'magic', 'fight', 'vp'])
  assert.deepEqual(tokens([pile('gold', 'x')]).unsure, ['gold'])
  const two = tokens([pile('gold', 3), pile('gold', 4)])
  assert.equal(two.gold, 7)
  assert.deepEqual(two.unsure, ['gold'])
})

test('one stack listed twice in the same place is a doubt', () => {
  const card = modelCard('citizen', 'Cleric', 3, { symbols: { ...none, holy: 1 } })
  const { cards } = read({ problem: null, tokens: [], cards: [card, { ...card, box: [2, 2, 102, 102] }] })
  assert.equal(cards[0].certain, true)
  assert.deepEqual(cards[1].unsure, ['count'])
  assert.deepEqual(cards[1].countAlternatives, [0])
})

test('two equal looks agree without doubts', () => {
  const both = reconcileReadings(read(tableOutput()), read(tableOutput()))
  assert.ok(both.cards.every((card) => card.certain))
  assert.equal(both.cards.length, 11)
  assert.equal(both.tokens.certain, true)
})

test('the same stack split another way is no disagreement', () => {
  const split = tableOutput()
  split.cards[0].count = 1
  split.cards.push({ ...split.cards[0], box: [0, 60, 100, 200], count: 3 })
  const both = reconcileReadings(read(tableOutput()), read(split))
  assert.ok(both.cards.every((card) => card.certain))
  assert.equal(both.cards.length, 11)
})

test('two looks that differ become doubts with both answers', () => {
  const other = tableOutput()
  other.cards[5].count = 4 // hired Knights
  other.cards[6].points = 5
  other.cards[7].monster_type = 'titan'
  other.cards[8].symbols = { ...none, soldier: 1 }
  other.cards.splice(1, 1) // no Rogues
  other.cards.push(modelCard('monster', 'Death Knight', 1, { box: [700, 0, 800, 140], points: 1, monster_type: 'warden' }))
  other.tokens[0].total = 6
  other.tokens.splice(1, 1)

  const both = reconcileReadings(read(tableOutput()), read(other))
  const card = (name, count) =>
    both.cards.find((each) => each.name === name && (count === undefined || each.count === count))
  assert.deepEqual(card('Knight', 5).unsure, ['count'])
  assert.deepEqual(card('Knight', 5).countAlternatives, [4])
  assert.deepEqual(card('Goblin King').unsure, ['points'])
  assert.deepEqual(card('Goblin Bomber').unsure, ['type'])
  assert.deepEqual(card('Foxgrove Palisade').unsure, ['symbols'])
  assert.deepEqual(card('Rogue').countAlternatives, [0])
  assert.deepEqual(card('Death Knight').countAlternatives, [0])
  assert.deepEqual(both.tokens.unsure, ['gold', 'magic'])
  assert.equal(both.tokens.magic, 2)
})

test('the size the model sees follows the documented examples', () => {
  assert.deepEqual(visionSize(1920, 1080), { width: 1920, height: 1080 })
  assert.deepEqual(visionSize(3840, 2160), { width: 2576, height: 1449 })
  const portrait = visionSize(3024, 4032)
  assert.ok(Math.ceil(portrait.width / 28) * Math.ceil(portrait.height / 28) <= 4784)
  assert.ok(Math.abs(portrait.width / portrait.height - 0.75) < 0.001)
})

test('image headers', () => {
  const png = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 4, 0, 0, 0, 3, 0])
  assert.deepEqual(readImageInfo(png), { mediaType: 'image/png', width: 1024, height: 768 })
  const jpeg = Uint8Array.from([255, 216, 255, 224, 0, 4, 0, 0, 255, 194, 0, 11, 8, 3, 0, 4, 0, 1, 1, 17, 0])
  assert.deepEqual(readImageInfo(jpeg), { mediaType: 'image/jpeg', width: 1024, height: 768 })
  const webp = new Uint8Array(30)
  webp.set([...'RIFF'].map((c) => c.charCodeAt(0)))
  webp.set([...'WEBPVP8X'].map((c) => c.charCodeAt(0)), 8)
  webp.set([255, 3, 0, 255, 2, 0], 24)
  assert.deepEqual(readImageInfo(webp), { mediaType: 'image/webp', width: 1024, height: 768 })
  assert.equal(readImageInfo(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg">')), null)
  assert.equal(readImageInfo(new Uint8Array(0)), null)
})

const PHOTO = { base64: 'AAAA', mediaType: 'image/jpeg', width: 1000, height: 500 }
const SETTINGS = { model: 'claude-opus-5-6', secondModel: null, effort: 'medium', passes: 2 }
const answer = (output, stop_reason = 'end_turn') => ({
  stop_reason,
  content: [{ type: 'thinking' }, { type: 'text', text: JSON.stringify(output) }],
})

test('the request keeps the fixed part first and cached, and the photo after it', () => {
  const request = (base64) => buildReadRequest({ photo: { ...PHOTO, base64 }, model: 'claude-opus-5-6', effort: 'medium' })
  const [first, second] = [request('AAAA'), request('BBBB')]
  assert.equal(first.system, second.system)
  assert.deepEqual(first.messages[0].content.slice(0, 2), second.messages[0].content.slice(0, 2))
  assert.ok(first.messages[0].content[1].cache_control)
  assert.equal(first.fallbacks, 'default')
  assert.equal('fallbacks' in buildReadRequest({ photo: PHOTO, model: 'claude-haiku-5-5', effort: 'low' }), false)
})

test('the schema only uses keywords that structured outputs accept', () => {
  const allowed = new Set(['type', 'properties', 'required', 'additionalProperties', 'items', 'enum', 'anyOf'])
  const visit = (schema) => {
    for (const key of Object.keys(schema)) assert.ok(allowed.has(key), key)
    if (schema.type === 'object') {
      assert.equal(schema.additionalProperties, false)
      assert.deepEqual(schema.required, Object.keys(schema.properties))
      Object.values(schema.properties).forEach(visit)
    }
    if (schema.items) visit(schema.items)
    schema.anyOf?.forEach(visit)
  }
  visit(buildReadRequest({ photo: PHOTO, model: 'm', effort: 'low' }).output_config.format.schema)
})

test('known names are listed once, by kind', () => {
  const prompt = buildSystemPrompt([
    { name: 'Cleric', kind: 'citizen' },
    { name: 'Goblin', kind: 'monster' },
    { name: 'Goblin', kind: 'monster' },
  ])
  assert.match(prompt, /Monsters: Goblin\n/)
  assert.doesNotMatch(buildSystemPrompt(), /<known_card_names>/)
})

test('two looks are taken, on the second model when there is one', async () => {
  const models = []
  const send = async (request) => {
    models.push(request.model)
    return answer(tableOutput())
  }
  const reading = await readPhoto(PHOTO, { ...SETTINGS, secondModel: 'claude-sonnet-5-6' }, [], send)
  assert.deepEqual(models, ['claude-opus-5-6', 'claude-sonnet-5-6'])
  assert.equal(reading.cards.length, 11)
  models.length = 0
  await readPhoto(PHOTO, { ...SETTINGS, passes: 1 }, [], send)
  assert.equal(models.length, 1)
})

test('unusable output is asked once more, then fails; API errors pass through', async () => {
  let calls = 0
  const flaky = async () => (++calls === 1 ? answer({}, 'schema_enforcement_failed') : answer(tableOutput()))
  assert.equal((await readPhoto(PHOTO, { ...SETTINGS, passes: 1 }, [], flaky)).cards.length, 11)
  assert.equal(calls, 2)
  await assert.rejects(
    readPhoto(PHOTO, SETTINGS, [], async () => answer({}, 'max_tokens')),
    UnusableOutputError
  )
  // A failed second look must not pass as a checked photo.
  let looks = 0
  const broken = Object.assign(new Error('overloaded'), { status: 529 })
  await assert.rejects(
    readPhoto(PHOTO, SETTINGS, [], async () => {
      looks += 1
      if (looks === 2) throw broken
      return answer(tableOutput())
    }),
    broken
  )
})

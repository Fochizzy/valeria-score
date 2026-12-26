import assert from 'node:assert/strict'
import test from 'node:test'
import { cards as dukes } from '../../data/cards.ts'
import { CARD_CATALOG } from '../../supabase/functions/_shared/tableau/catalog.ts'
import { validateReading } from '../../supabase/functions/_shared/tableau/validate.ts'
import { calculateTotalScore } from '../scoring.ts'
import { readingsFrom, ScanError, toScanError } from './errors.ts'
import { modelCard, none, SIZE, tableOutput } from './fixtures.js'
import {
  acceptAllChecks,
  addReading,
  applyCheckAnswer,
  changeDuke,
  detectDuke,
  mergeReadings,
  removeReading,
  replaceReading,
  resolveCard,
  setRemainingTokensToZero,
  targetPhotoSize,
  toScoreSuggestion,
  undoCheckAnswer,
} from './index.ts'

const read = (output) => validateReading(output, SIZE)
const table = (change = () => {}) => {
  const output = tableOutput()
  change(output)
  return read(output)
}
const photo = (cards, tokens = []) => read({ problem: null, cards, tokens })
const kinds = (suggestion) => suggestion.checks.map((check) => check.kind)
const find = (suggestion, kind) => suggestion.checks.find((check) => check.kind === kind)

const WARYN = 'waryn_lord_of_rogues' // hammer 1, key 2
const MULHOLLAND = 'mulholland_the_brave' // citizens 2
const MICO = 'mico_the_monster_slayer' // monsters 1, boss 5
const HROTHGAR = 'hrothgar_the_conqueror' // monsters 2, lieutenant 1
const AGUILAR = 'aguilar_the_gilded_knight' // no symbols or citizens

test('a clear photo needs no taps, and domain symbols count', () => {
  const suggestion = toScoreSuggestion([table()], WARYN)
  assert.deepEqual(suggestion.checks, [])
  const { inputs } = suggestion
  assert.deepEqual(
    [inputs.gold, inputs.magic, inputs.fight, inputs.vp],
    [5, 2, 0, 7]
  )
  assert.equal(inputs.hammer, 2 + 3, 'two hired Peasants and three on Halfpenny Hill')
  assert.equal(inputs.key, 2 + 1, 'two Rogues and one on Foxgrove Palisade')
  assert.equal(inputs.holy, 0, 'not scored by this duke')
  assert.equal(inputs.monsterPoints, 7)
  assert.equal(inputs.domainPoints, 5)
  assert.ok(Object.values(suggestion.fields).every((status) => status === 'sure'))
  assert.equal(suggestion.fields.holy, undefined)
  const waryn = dukes.find(({ slug }) => slug === WARYN)
  assert.equal(calculateTotalScore(waryn, inputs), 2 + 7 + 5 + 6 + 7 + 5)
})

test('every duke gets a suggestion that survives JSON', () => {
  for (const { slug } of dukes) {
    const suggestion = toScoreSuggestion([table()], slug)
    const stored = JSON.parse(JSON.stringify(suggestion))
    assert.deepEqual(acceptAllChecks(stored).checks, [], slug)
  }
  assert.throws(() => toScoreSuggestion([], 'nobody'))
})

test('starting cards are asked about only when citizens score', () => {
  const suggestion = toScoreSuggestion([table()], MULHOLLAND)
  assert.deepEqual(kinds(suggestion), ['starter'])
  assert.equal(suggestion.inputs.citizenCount, 13)
  assert.equal(suggestion.fields.citizenCount, 'check')
  const counted = applyCheckAnswer(suggestion, 'starter', { optionId: 'c:yes' })
  assert.equal(counted.inputs.citizenCount, 15)
  assert.equal(counted.fields.citizenCount, 'sure')
  assert.equal(applyCheckAnswer(suggestion, 'starter', { optionId: 'c:no' }).inputs.citizenCount, 13)
})

test('a Peasant whose corner is hidden leads from symbol to starting card', () => {
  const hidden = photo([modelCard('citizen', 'Peasant', 1, { unsure: ['symbols'], doubt: 'Corner hidden' })])
  let suggestion = toScoreSuggestion([hidden], MULHOLLAND)
  assert.equal(find(suggestion, 'symbols').suggestedOptionId, null)
  assert.ok(find(suggestion, 'symbols').options.some(({ label }) => label === 'No symbol'))
  suggestion = applyCheckAnswer(suggestion, 'p0c0:symbols', { optionId: 's:0000' })
  assert.ok(find(suggestion, 'starter'))
  assert.equal(find(suggestion, 'symbols'), undefined)
})

test('a doubt is only asked when it can change this duke\'s score', () => {
  const unsure = table((output) => {
    output.cards[0].unsure = ['count', 'symbols'] // Clerics
    output.cards[0].doubt = 'Glare'
  })
  assert.deepEqual(kinds(toScoreSuggestion([unsure], AGUILAR)), [])
  assert.deepEqual(kinds(toScoreSuggestion([unsure], WARYN)), [], 'holy does not score')
  assert.deepEqual(kinds(toScoreSuggestion([unsure], MULHOLLAND)), ['count', 'starter'])
})

test('answering a count changes the sum, and can be undone', () => {
  const unsure = table((output) => {
    output.cards[1].unsure = ['count'] // Rogues
    output.cards[1].doubt = 'Lower cards hidden'
  })
  const suggestion = toScoreSuggestion([unsure], WARYN)
  const [check] = suggestion.checks
  assert.equal(check.reason, 'Lower cards hidden')
  assert.equal(check.suggestedOptionId, 'n:2')
  assert.deepEqual(check.options.map(({ label }) => label), ['1', '2', '3', '4'])
  assert.deepEqual(check.affects, ['key'])
  assert.equal(suggestion.fields.key, 'check')

  const answered = applyCheckAnswer(suggestion, check.id, { optionId: 'n:4' })
  assert.equal(answered.inputs.key, 5)
  assert.equal(answered.fields.key, 'sure')
  assert.equal(applyCheckAnswer(suggestion, check.id, { value: 9 }).inputs.key, 10)
  assert.deepEqual(undoCheckAnswer(answered, check.id), suggestion)
})

test('answers that do not fit change nothing', () => {
  const suggestion = toScoreSuggestion([photo([])], WARYN)
  const before = structuredClone(suggestion)
  for (const [id, answer] of [
    ['nothing', { value: 1 }],
    ['token:gold', { value: -1 }],
    ['token:gold', { value: 1.5 }],
    ['token:gold', { optionId: 'n:77' }],
    ['none:domains', { value: 3 }],
    ['none:domains', { optionId: 'add' }],
  ]) {
    assert.deepEqual(applyCheckAnswer(suggestion, id, answer), before)
  }
})

test('missing tokens are missing, not zero', () => {
  const suggestion = toScoreSuggestion([table((output) => (output.tokens = []))], WARYN)
  assert.deepEqual(kinds(suggestion), ['token', 'token', 'token', 'token'])
  assert.deepEqual(
    suggestion.checks.map(({ title }) => title),
    [
      'How much gold is left?',
      'How much mana is left?',
      'How much fight is left?',
      'How many victory point tokens?',
    ],
    'the names on the score rows below'
  )
  assert.equal(suggestion.fields.gold, 'missing')
  assert.equal(suggestion.checks[0].suggestedOptionId, null)
  assert.equal(acceptAllChecks(suggestion).fields.gold, 'missing', 'there is nothing to accept')
  const typed = applyCheckAnswer(suggestion, 'token:gold', { value: 6 })
  const done = setRemainingTokensToZero(typed)
  assert.deepEqual([done.inputs.gold, done.inputs.vp, done.checks.length], [6, 0, 0])
  assert.equal(done.fields.vp, 'sure')
})

test('no domains in any photo is a question, not zero', () => {
  const noDomains = table((output) => (output.cards = output.cards.filter(({ kind }) => kind !== 'domain')))
  const suggestion = toScoreSuggestion([noDomains], WARYN)
  assert.deepEqual(kinds(suggestion), ['none'])
  assert.equal(suggestion.fields.domainPoints, 'missing')
  assert.equal(suggestion.fields.key, 'check', 'domains also carry symbols')
  const done = applyCheckAnswer(suggestion, 'none:domains', { optionId: 'z:none' })
  assert.deepEqual([done.fields.domainPoints, done.fields.key], ['sure', 'sure'])
})

test('nothing photographed yet: everything is missing', () => {
  const suggestion = toScoreSuggestion([], WARYN)
  assert.ok(Object.values(suggestion.fields).every((status) => status === 'missing'))
})

test('a bad photo comes first and leaves nothing sure', () => {
  const bad = table((output) => (output.problem = 'Too dark.'))
  const suggestion = toScoreSuggestion([bad], WARYN)
  assert.equal(suggestion.checks[0].kind, 'photo')
  assert.equal(suggestion.checks[0].options[0].action, 'retake')
  assert.ok(Object.values(suggestion.fields).every((status) => status !== 'sure'))
  const used = applyCheckAnswer(suggestion, 'p0:photo', { optionId: 'use' })
  assert.deepEqual(used.checks, [])
  assert.deepEqual(replaceReading(suggestion, 0, table()).checks, [])
})

test('Titan and Warden: only a Titan counts for Hrothgar, both are monsters', () => {
  const monsters = photo(
    [
      modelCard('monster', 'Made Up Giant', 1, { points: 5, monster_type: 'titan' }),
      modelCard('monster', 'Goblin Bomber', 1, { box: [200, 0, 300, 100], points: 3, monster_type: 'warden' }),
    ],
    tableOutput().tokens
  )
  const suggestion = applyCheckAnswer(toScoreSuggestion([monsters], HROTHGAR), 'none:domains', { optionId: 'z:none' })
  assert.deepEqual(suggestion.checks, [])
  assert.deepEqual([suggestion.inputs.monstersCount, suggestion.inputs.lieutenantCount], [2, 1])
})

test('a monster type is asked only for the types that score', () => {
  const unclear = table((output) => {
    output.cards[7] = modelCard('monster', 'Unlisted Thing', 1, { points: 2, unsure: ['type'], doubt: 'Glare' })
  })
  assert.deepEqual(kinds(toScoreSuggestion([unclear], WARYN)), [])
  const suggestion = toScoreSuggestion([unclear], MICO)
  const [check] = suggestion.checks
  assert.equal(check.title, 'Is Unlisted Thing a Boss?')
  assert.deepEqual(check.options.map(({ label }) => label), ['Boss', 'Another type'])
  assert.equal(applyCheckAnswer(suggestion, check.id, { optionId: 't:boss' }).inputs.bossCount, 2)
})

test('monster types have the names of the score rows', () => {
  const unclear = photo([modelCard('monster', 'Unlisted Thing', 1, { points: 2, unsure: ['type'], doubt: 'Glare' })])
  assert.equal(find(toScoreSuggestion([unclear], HROTHGAR), 'type').title, 'Is Unlisted Thing a Lieutenant?')
})

test('an unknown card is asked for its kind, then for what that kind needs', () => {
  const unknown = table((output) => output.cards.push(modelCard('unknown', null, 1, { box: [800, 0, 900, 140] })))
  let suggestion = toScoreSuggestion([unknown], WARYN)
  assert.deepEqual(kinds(suggestion), ['kind'])
  const mine = applyCheckAnswer(suggestion, 'p0c11:kind', { optionId: 'k:none' })
  assert.deepEqual(mine.checks, [])
  assert.equal(mine.cards.at(-1).excluded, true)
  suggestion = applyCheckAnswer(suggestion, 'p0c11:kind', { optionId: 'k:monster' })
  assert.deepEqual(kinds(suggestion), ['points'])
  suggestion = applyCheckAnswer(suggestion, 'p0c11:points', { optionId: 'n:4' })
  assert.deepEqual(suggestion.checks, [])
  assert.equal(suggestion.inputs.monsterPoints, 11)
})

const cleric = (count, extra) => modelCard('citizen', 'Cleric', count, { symbols: { ...none, holy: 1 }, ...extra })
const HOLY = 'isabella_the_righteous'

test('one card name in two photos is asked, not doubled quietly', () => {
  const first = table()
  const second = photo([cleric(3)])
  const suggestion = toScoreSuggestion([first, second], HOLY)
  assert.equal(suggestion.inputs.holy, 7)
  assert.equal(suggestion.fields.holy, 'check')
  const [check] = suggestion.checks
  assert.equal(check.kind, 'duplicate')
  assert.deepEqual(check.options.map(({ label }) => label), ['Same (4)', 'Different (7)'])
  const same = applyCheckAnswer(suggestion, check.id, { optionId: 'd:same' })
  assert.equal(same.inputs.holy, 4)
  assert.deepEqual(same.checks, [])
  assert.equal(applyCheckAnswer(suggestion, check.id, { optionId: 'd:different' }).inputs.holy, 7)
})

test('the same photo twice is one question, with the same cards as the default', () => {
  const suggestion = toScoreSuggestion([table(), table()], WARYN)
  assert.deepEqual(kinds(suggestion), ['duplicate', 'token', 'token', 'token', 'token'])
  assert.equal(suggestion.inputs.key, 3)
  assert.equal(suggestion.inputs.domainPoints, 5)
  assert.equal(suggestion.checks[0].suggestedOptionId, 'd:same')
  assert.equal(suggestion.inputs.gold, 10)
  assert.equal(applyCheckAnswer(suggestion, 'token:gold', { optionId: 'n:5' }).inputs.gold, 5)
})

test('mergeReadings lists cards, overlaps and token piles', () => {
  const merged = mergeReadings([table(), photo([cleric(3)])])
  assert.equal(merged.cards.length, 12)
  assert.equal(merged.overlaps.length, 1)
  assert.deepEqual([merged.overlaps[0].firstCount, merged.overlaps[0].secondCount], [4, 3])
  assert.equal(merged.tokens.gold.length, 1)
})

test('retake drops the answers of that photo only; adding keeps them all', () => {
  const unsure = (output) => {
    output.cards[1].unsure = ['count']
    output.cards[1].doubt = 'Hidden'
  }
  const other = photo([modelCard('monster', 'Unlisted', 1, { points: 2, monster_type: 'beast', unsure: ['points'], doubt: 'Dark' })])
  let suggestion = toScoreSuggestion([table(unsure), other], WARYN)
  suggestion = applyCheckAnswer(suggestion, 'p0c1:count', { optionId: 'n:3' })
  suggestion = applyCheckAnswer(suggestion, 'p1c0:points', { optionId: 'n:3' })
  assert.deepEqual(suggestion.checks, [])

  assert.deepEqual(replaceReading(suggestion, 1, other).checks.map(({ id }) => id), ['p1c0:points'])
  assert.deepEqual(addReading(suggestion, photo([])).checks, [])
  assert.equal(addReading(suggestion, photo([])).inputs.key, 4)
  const removed = removeReading(suggestion, 0)
  assert.equal(removed.readings.length, 1)
  assert.equal(removed.answers['p0c1:count'], undefined)
  assert.equal(removed.answers['p1c0:points'], undefined)
})

test('a token answer stands until a new photo shows that token', () => {
  const [gold] = tableOutput().tokens
  let suggestion = toScoreSuggestion([table((output) => (output.tokens = []))], WARYN)
  suggestion = applyCheckAnswer(suggestion, 'token:gold', { value: 2 })
  assert.equal(addReading(suggestion, photo([])).inputs.gold, 2)
  const seen = addReading(suggestion, photo([], [gold]))
  assert.equal(seen.inputs.gold, 5)
})

test('another duke keeps the answers', () => {
  let suggestion = toScoreSuggestion([table()], MULHOLLAND)
  suggestion = applyCheckAnswer(suggestion, 'starter', { optionId: 'c:yes' })
  const back = changeDuke(changeDuke(suggestion, WARYN), MULHOLLAND)
  assert.deepEqual(back, suggestion)
})

const reading = (kind, name, extra = {}) =>
  validateReading({ problem: null, tokens: [], cards: [modelCard(kind, name, 1, extra)] }, SIZE).cards[0]
const catalog = (values) => [
  {
    name: 'Stone Ogre',
    kind: 'monster',
    symbols: { hammer: 0, helmet: 0, key: 0, holy: 0 },
    points: 5,
    monsterType: 'beast',
    source: 'test',
    verified: true,
    ...values,
  },
]

test('a verified catalog value settles a doubt; an unverified one is asked', () => {
  const hidden = reading('monster', 'Stone Ogre', { monster_type: 'beast', unsure: ['points'] })
  const settled = resolveCard(hidden, catalog())
  assert.equal(settled.card.points, 5)
  assert.deepEqual(settled.card.unsure, [])
  const open = resolveCard(hidden, catalog({ verified: false }))
  assert.equal(open.card.points, 5)
  assert.deepEqual(open.card.unsure, ['points'])
})

test('a clear photo that disagrees with the catalog is always asked', () => {
  const clear = reading('monster', 'Stone Ogre', { points: 3, monster_type: 'beast' })
  const verified = resolveCard(clear, catalog())
  assert.equal(verified.card.points, 5)
  assert.deepEqual(verified.card.unsure, ['points'])
  assert.deepEqual(verified.alternatives.points, [3, 5])
  const single = resolveCard(clear, catalog({ verified: false }))
  assert.equal(single.card.points, 3)
  assert.deepEqual(single.card.unsure, ['points'])
})

test('misread names match, vague ones do not', () => {
  const lookup = (name, extra) =>
    resolveCard(reading('monster', name, { points: 5, monster_type: 'beast', ...extra }), catalog())
  assert.equal(lookup('Stone 0gre').card.name, 'Stone Ogre')
  assert.equal(lookup('Stone').inCatalog, false)
  assert.equal(lookup(null).inCatalog, false)
  // A guessed name must not fill in a number that was not seen.
  const guessed = resolveCard(reading('monster', 'Stone Ogre', { monster_type: 'beast', unsure: ['name', 'points'] }), catalog())
  assert.ok(guessed.card.unsure.includes('points'))
})

test('namesakes with different values are used only when the photo picks one', () => {
  const two = [...catalog(), ...catalog({ points: 7 })]
  const picked = resolveCard(reading('monster', 'Stone Ogre', { points: 7, monster_type: 'beast' }), two)
  assert.equal(picked.inCatalog, true)
  assert.deepEqual(picked.card.unsure, [])
  const hidden = resolveCard(reading('monster', 'Stone Ogre', { monster_type: 'beast' }), two)
  assert.equal(hidden.inCatalog, false)
  assert.deepEqual(hidden.card.unsure, ['points'])
})

test('every catalog card, read as printed, settles without a question', () => {
  const type = { lieutenant: 'titan' }
  for (const card of CARD_CATALOG) {
    const { hammer, helmet, key, holy } = card.symbols
    const seen = reading(card.kind, card.name, {
      symbols: { worker: hammer, soldier: helmet, shadow: key, holy },
      points: card.points,
      monster_type: type[card.monsterType] ?? card.monsterType,
    })
    assert.deepEqual(resolveCard(seen).card.unsure, [], card.name)
  }
})

test('the duke is suggested from its name', () => {
  assert.deepEqual(detectDuke([table()]).slug, WARYN)
  assert.equal(detectDuke([table()]).certain, true)
  assert.equal(detectDuke([photo([])]), null)
  assert.equal(detectDuke([photo([modelCard('duke', 'Someone Else', 1)])]), null)
  const two = [table(), photo([modelCard('duke', 'Mico the Monster Slayer', 1)])]
  assert.equal(detectDuke(two).certain, false)
})

test('photos are scaled to what the model can use', () => {
  const size = targetPhotoSize(4032, 3024)
  assert.ok(size.width > 2100 && size.width <= 2576)
  assert.deepEqual(targetPhotoSize(800, 600), { width: 800, height: 600 })
})

test('server errors become typed errors', async () => {
  const http = (status, body) => ({
    name: 'FunctionsHttpError',
    context: { status, json: async () => body },
  })
  const code = async (error) => (await toScanError(error)).code
  const limited = await toScanError(http(429, { error: { code: 'user_limit', message: 'm', retryAfterSeconds: 60 } }))
  assert.ok(limited instanceof ScanError)
  assert.deepEqual([limited.code, limited.retryAfterSeconds, limited.canRetry], ['user_limit', 60, false])
  assert.equal(await code(http(404, { code: 'NOT_FOUND' })), 'not_configured')
  assert.equal(await code(http(401, {})), 'not_signed_in')
  assert.equal(await code(http(500, { error: { code: 'surprise' } })), 'busy')
  assert.equal(await code({ name: 'FunctionsFetchError' }), 'offline')
  assert.equal(await code({ name: 'FunctionsHttpError', context: { json: async () => { throw new Error('html') } } }), 'busy')
})

test('a reply with the wrong shape is refused', () => {
  assert.equal(readingsFrom({ readings: [table()] }, 1).length, 1)
  for (const data of [null, {}, { readings: [] }, { readings: [{}] }]) {
    assert.throws(() => readingsFrom(data, 1), { code: 'reader_failed' })
  }
})

// A photo with single cards, to compare the shape of a fan with.
const besides = (card) => [
  modelCard('citizen', 'Cleric', 1, { box: [0, 0, 100, 140], symbols: { ...none, holy: 1 } }),
  modelCard('citizen', 'Monk', 1, { box: [110, 0, 210, 140], symbols: { ...none, holy: 1 } }),
  modelCard('citizen', 'Paladin', 1, { box: [220, 0, 320, 140], symbols: { ...none, holy: 1 } }),
  card,
]
const rogues = (count, box, extra = {}) =>
  modelCard('citizen', 'Rogue', count, { box, symbols: { ...none, shadow: 1 }, ...extra })
const asksForRogues = (cards) =>
  toScoreSuggestion([photo(cards)], WARYN).checks.some(({ id }) => id === `p0c${cards.length - 1}:count`)

test('many cards in a short fan are asked about, even when the reader was sure', () => {
  assert.ok(asksForRogues(besides(rogues(5, [400, 0, 500, 172]))), 'strips of 6% downwards')
  assert.ok(asksForRogues(besides(rogues(5, [400, 0, 524, 140]))), 'strips of 6% sideways')
  assert.equal(asksForRogues(besides(rogues(5, [400, 0, 500, 224]))), false, 'strips of 15%')
  assert.equal(asksForRogues(besides(rogues(3, [400, 0, 500, 150]))), false, 'few cards')
  assert.equal(asksForRogues([rogues(5, [400, 0, 500, 172])]), false, 'nothing to compare with')
  assert.equal(asksForRogues(besides(rogues(5, null))), false, 'no position')
})

test('the shape of the photo does not matter for thin fans', () => {
  const cards = besides(rogues(5, [400, 0, 500, 172]))
  for (const size of [SIZE, { width: 500, height: 1000 }]) {
    const reading = validateReading({ problem: null, cards, tokens: [] }, size)
    assert.ok(toScoreSuggestion([reading], WARYN).checks.some(({ id }) => id === 'p0c3:count'))
  }
})

const coveredDomain = (symbols, unsure = ['name', 'symbols', 'points']) =>
  photo([modelCard('domain', null, 1, { symbols: { ...none, ...symbols }, unsure, doubt: 'Covered' })])

test('every domain in the catalog can be answered when the photo shows its first symbol only', () => {
  const domains = CARD_CATALOG.filter(({ kind }) => kind === 'domain')
  const names = { hammer: 'worker', helmet: 'soldier', key: 'shadow', holy: 'holy' }
  for (const { slug, multipliers } of dukes) {
    const scored = Object.keys(names).filter((key) => multipliers[key] > 0)
    if (scored.length === 0) continue
    for (const { name, symbols } of domains) {
      const first = Object.keys(names).find((key) => symbols[key] > 0)
      const suggestion = toScoreSuggestion([coveredDomain({ [names[first]]: 1 })], slug)
      const check = find(suggestion, 'symbols')
      const option = check.options.find(({ id }) =>
        scored.every((key) => Number(id[2 + Object.keys(names).indexOf(key)]) === symbols[key])
      )
      assert.ok(option, `${slug}: ${name}`)
      assert.equal(new Set(check.options.map(({ label }) => label)).size, check.options.length)
      const { inputs } = applyCheckAnswer(suggestion, check.id, { optionId: option.id })
      for (const key of scored) assert.equal(inputs[key], symbols[key])
    }
  }
})

test('the first symbols of a covered domain are not taken as the answer', () => {
  const suggestion = toScoreSuggestion([coveredDomain({ worker: 1, soldier: 1, holy: 1 })], WARYN)
  assert.equal(find(suggestion, 'symbols').suggestedOptionId, null)
  assert.ok(acceptAllChecks(suggestion).checks.some(({ kind }) => kind === 'symbols'))
  const complete = toScoreSuggestion([coveredDomain({ worker: 1, soldier: 1, holy: 1 }, ['name', 'points'])], WARYN)
  assert.equal(find(complete, 'symbols'), undefined)
  // Worker + Soldier + Holy domains are worth 2 to 5 points.
  assert.deepEqual(find(complete, 'points').options.map(({ label }) => label), ['2', '3', '4', '5'])
  assert.equal(find(complete, 'points').allowNumber, true)
})

test('a symbol answer is asked again for a duke that scores other symbols', () => {
  const asked = toScoreSuggestion([coveredDomain({ worker: 1 })], 'karsten_the_wolf') // hammer
  const check = find(asked, 'symbols')
  const answered = applyCheckAnswer(asked, check.id, { optionId: check.options[0].id })
  assert.equal(find(answered, 'symbols'), undefined)
  assert.ok(find(changeDuke(answered, 'isabella_the_righteous'), 'symbols'), 'helmet and holy')
  assert.equal(find(changeDuke(answered, 'shem_the_north_sea_guardian'), 'symbols'), undefined, 'hammer')
})

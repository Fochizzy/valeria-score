#!/usr/bin/env node
/**
 * Counts the taps a player needs to score from a card photo, on the real
 * screens at iPhone and Pixel size, and keeps a picture of every state.
 *
 *   node scripts/e2e/scan-taps.mjs [--shots=dir] [--only=typical,offline]
 *                                  [--build=stale-ok] [--scale=2]
 *
 * The backend is the local stack; only the photo reader is canned, so this
 * says nothing about how well cards are recognized. The phone's own camera
 * is not on a web page: its shutter and "Use Photo" are added as 2 taps per
 * photo. See docs/taps.md.
 */
import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'

import { cards } from '../../data/cards.ts'
import { CARD_CATALOG } from '../../supabase/functions/_shared/tableau/catalog.ts'
import { startGateway } from './local-stack/gateway.mjs'
import {
  connectDb,
  ensureStack,
  parseArgs,
  publishableKey,
  repoRoot,
  stateDir,
} from './local-stack/stack.mjs'
import { ensureWebBuild, startWebServer } from './local-stack/web.mjs'

const require = createRequire(import.meta.url)
const { createClient } = require('@supabase/supabase-js')
const options = parseArgs(process.argv.slice(2))
const shots = path.resolve(options.shots || path.join(stateDir, 'shots', 'scan-taps'))
const CAMERA_TAPS = 2

function loadPlaywright() {
  for (const name of ['playwright', '/opt/node-tools/node_modules/playwright']) {
    try {
      return require(name)
    } catch {
      // Try the next place.
    }
  }
  throw new Error('Playwright is missing: npm install --no-save playwright && npx playwright install chromium')
}

// ---------------------------------------------------------------- readings

const noSymbols = { hammer: 0, helmet: 0, key: 0, holy: 0 }
const SLOTS = 6

/** Where card number `index` lies in the drawn photo, 0..1. */
const slot = (index) => ({
  x: 0.03 + (index % SLOTS) * 0.16,
  y: 0.05 + Math.floor(index / SLOTS) * 0.32,
  w: 0.14,
  h: 0.27,
})

function reading(dukeSlug, stacks, tokens, doubts = {}) {
  const read = stacks.map(([name, count], index) => {
    const card = CARD_CATALOG.find((item) => item.name === name)
    assert.ok(card, `${name} is in the catalog`)
    return {
      name,
      kind: card.kind,
      count,
      symbols: card.symbols,
      points: card.points,
      monsterType: card.monsterType,
      certain: !doubts[name],
      doubt: doubts[name] ?? null,
      unsure: doubts[name] ? ['count'] : [],
      countAlternatives: doubts[name] ? [count - 1] : [],
      box: slot(index),
    }
  })
  if (dukeSlug) {
    read.push({
      name: cards.find((card) => card.slug === dukeSlug).name,
      kind: 'duke',
      count: 1,
      symbols: noSymbols,
      points: null,
      monsterType: null,
      certain: true,
      doubt: null,
      box: slot(stacks.length),
    })
  }
  return {
    cards: read,
    tokens: { gold: null, magic: null, fight: null, vp: null, ...tokens, certain: true, doubt: null },
    problem: null,
  }
}

const STACKS = [
  ['Cleric', 4],
  ['Merchant', 3],
  ['Archer', 2],
  ['Rogue', 3],
  ['Champion', 2],
  ['Goblin', 3],
  ['Dire Bear', 2],
  ['Goblin King', 1],
  ['Spider Queen', 1],
  ['Foxgrove Palisade', 1],
  ['Eye of Asteraten', 1],
]
const ALL_TOKENS = { gold: 7, fight: 4, magic: 5, vp: 18 }
const DOUBTS = {
  Cleric: 'Glare covers the lower cards.',
  Rogue: 'One card may be under the Champion.',
  Goblin: 'The edge of the stack is not clear.',
}

/** What the player does in each case; `steps` are taps after the camera. */
const CASES = {
  everything: {
    title: 'Everything readable, duke and tokens in the photo',
    duke: 'waybright_the_wise',
    reading: reading('waybright_the_wise', STACKS, ALL_TOKENS),
  },
  typical: {
    title: 'Two counts unclear, no gold, fight or mana in the photo',
    duke: 'mico_the_monster_slayer',
    reading: reading('mico_the_monster_slayer', STACKS, { vp: 18 }, {
      Goblin: DOUBTS.Goblin,
      'Dire Bear': 'One card is upside down.',
    }),
    numbers: { gold: 7, fight: 4, magic: 5 },
  },
  spent: {
    title: 'Two counts unclear, gold, fight and mana all spent',
    duke: 'waybright_the_wise',
    reading: reading('waybright_the_wise', STACKS, { vp: 18 }, {
      Cleric: DOUBTS.Cleric,
      Rogue: DOUBTS.Rogue,
    }),
    noneLeft: true,
  },
  hard: {
    title: 'Duke and tokens not in the photo, one count unclear',
    duke: 'aguilar_the_gilded_knight',
    reading: reading(null, STACKS, {}, DOUBTS),
    numbers: { gold: 7, fight: 4, magic: 5, vp: 18 },
    most: 10,
  },
}

// ---------------------------------------------------------------- set-up

const { chromium, devices } = loadPlaywright()
const started = Date.now()
const [info, dir] = await Promise.all([
  ensureStack(options.stack || 'main', { log: () => {} }),
  ensureWebBuild({ allowStale: options.build === 'stale-ok', log: console.log }),
])
await mkdir(shots, { recursive: true })
/** Set per session: `async () => ({ status, json, delayMs })`. */
const answers = new Map()
const gateway = await startGateway(info, {
  functions: {
    'read-tableau': async ({ body }) => {
      assert.ok(body.photos?.length > 0 && body.photos[0].base64.length > 1000, 'a photo arrives')
      return answers.get(body.sessionId)(body)
    },
  },
})
const web = await startWebServer(dir, { supabaseUrl: gateway.url })
const db = await connectDb(info)
const browser = await chromium.launch()

async function drawPhoto() {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1200 } })
  const slugs = STACKS.map(([name]) => name)
  const art = (await readFile(path.join(repoRoot, 'assets/cards/waybright_the_wise.webp'))).toString('base64')
  await page.setContent(
    `<body style="margin:0;height:100vh;position:relative;font:700 21px Georgia;
      background:repeating-linear-gradient(4deg,#7a5230 0 38px,#6d4829 38px 41px,#805735 41px 90px)">` +
      [...slugs, ''].map((name, index) => {
        const { x, y, w, h } = slot(index)
        const count = STACKS[index]?.[1] ?? 1
        const box = (shift) =>
          `position:absolute;left:${x * 100}%;top:calc(${y * 100}% + ${shift}px);width:${w * 100}%;height:${h * 78}%;
           border-radius:12px;box-sizing:border-box;box-shadow:0 3px 8px #0007;`
        if (!name) return `<img src="data:image/webp;base64,${art}" style="${box(0)};object-fit:cover">`
        const hue = 25 + index * 29
        return Array.from({ length: count }, (_, copy) =>
          `<div style="${box(copy * 24)}border:7px solid #efe4c8;color:#3b2a14;
            background:linear-gradient(#efe4c8 0 26px,hsl(${hue} 45% 55%) 26px 72%,#e4d5b0 72%)">
            <div style="text-align:center;line-height:24px;white-space:nowrap;overflow:hidden">${name}</div></div>`
        ).join('')
      }).join('') +
      '</body>'
  )
  const file = await page.screenshot({ type: 'jpeg', quality: 85 })
  await page.close()
  return { name: 'table.jpg', mimeType: 'image/jpeg', buffer: file }
}
const photo = await drawPhoto()

let count = 0
async function createTable(guests = []) {
  const id = `${process.pid}-${Date.now()}-${count++}`
  const login = { email: `scan-${id}@example.test`, password: 'correct horse battery' }
  const client = createClient(gateway.url, publishableKey, { auth: { persistSession: false } })
  const { data: signedUp, error } = await client.auth.signUp({
    ...login,
    options: { data: { display_name: 'Hanna' } },
  })
  assert.ifError(error)
  const user = signedUp.user.id
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const joinCode = Array.from({ length: 6 }, () => alphabet[Math.floor(Math.random() * 32)]).join('')
  const table = await client
    .from('game_sessions')
    .insert({ created_by: user, expected_player_count: Math.max(2, guests.length + 1), join_code: joinCode })
    .select()
    .single()
  assert.ifError(table.error)
  assert.ifError(
    (await client.from('session_players').insert({ session_id: table.data.id, user_id: user })).error
  )
  for (const name of guests) {
    const profile = await client
      .from('guest_profiles')
      .insert({ owner_user_id: user, display_name: name })
      .select()
      .single()
    assert.ifError(profile.error)
    const seat = await client.from('session_scores').insert({
      session_id: table.data.id,
      owner_user_id: user,
      player_name: name,
      guest_profile_id: profile.data.id,
      guest_entry_id: crypto.randomUUID(),
      inputs: {},
      score_total: 0,
      included_in_stats: false,
      updated_at: new Date().toISOString(),
    })
    assert.ifError(seat.error)
  }
  return { id: table.data.id, joinCode, auth: signedUp.session }
}

const errors = []
const consoleLines = []
async function openPhone(label, table) {
  const device = devices[label]
  const context = await browser.newContext({
    ...device,
    defaultBrowserType: undefined,
    ...(options.scale ? { deviceScaleFactor: Number(options.scale) } : {}),
  })
  const allowed = [new URL(web.url).host, new URL(gateway.url).host]
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url())
    return ['data:', 'blob:'].includes(url.protocol) || allowed.includes(url.host)
      ? route.continue()
      : route.abort()
  })
  const host = new URL(gateway.url).hostname.split('.')[0]
  await context.addInitScript(
    ([key, session]) => {
      if (!localStorage.getItem('e2e')) localStorage.setItem(key, session)
      localStorage.setItem('e2e', '1')
    },
    [`sb-${host}-auth-token`, JSON.stringify(table.auth)]
  )
  const page = await context.newPage()
  page.setDefaultTimeout(15_000)
  const phone = { label, context, page, taps: 0, camera: 0, log: [], prefix: '' }
  page.on('console', (message) => consoleLines.push(`${label}: ${message.text().slice(0, 300)}`))
  page.on('pageerror', (error) => errors.push(`${label}: ${error.message}`))
  phone.shot = async (name) => {
    await page.waitForTimeout(250)
    await page.screenshot({ path: path.join(shots, `${phone.prefix}${name}.png`) })
  }
  phone.button = (name) =>
    page
      .getByRole('button', { name, exact: typeof name === 'string', disabled: false })
      .filter({ visible: true })
      .last()
  phone.tap = async (name) => {
    await phone.button(name).tap()
    phone.taps++
    phone.log.push(String(name))
  }
  phone.photograph = async (name) => {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), phone.tap(name)])
    phone.camera += CAMERA_TAPS
    await chooser.setFiles(photo)
  }
  phone.checkTargets = async (where) => {
    const small = await page.evaluate(() =>
      [...document.querySelectorAll('[role=button]')]
        .map((node) => [node.getAttribute('aria-label') || node.textContent, node.getBoundingClientRect()])
        // The score sheet's own - and + are 36 px wide by design, with room around them.
        .filter(([name]) => !/: one (less|more)$/.test(name))
        .filter(([, box]) => box.width && (box.height < 43.5 || box.width < 43.5))
        .map(([name, box]) => `${name} ${Math.round(box.width)}x${Math.round(box.height)}`)
    )
    const wide = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
    assert.equal(wide, false, `${where}: fits the width`)
    if (small.length) phone.small = [...new Set([...(phone.small ?? []), ...small])]
  }
  phone.openScore = async () => {
    await page.goto(`${web.url}/score?sessionId=${table.id}&joinCode=${table.joinCode}`)
    await phone.button(/Photograph|Finish my photo/).waitFor()
  }
  return phone
}

const readerSays = (table, json, delayMs = 400) =>
  answers.set(table.id, async () => ({ json: { readings: [json] }, delayMs: Math.max(700, delayMs) }))
const rows = async (table) =>
  (
    await db.query('select * from session_scores where session_id = $1 and duke_slug is not null', [
      table.id,
    ])
  ).rows

/** Answers whatever the screen asks until it can be saved. */
async function answerAll(phone, story, name) {
  const { page } = phone
  const { duke, numbers = {}, noneLeft } = story
  const labels = { gold: 'Gold', fight: 'Fight', magic: 'Mana', vp: 'Victory Points' }
  const seen = new Set()
  await page.getByText('Reading the cards', { exact: true }).waitFor()
  const shoot = async (state) => {
    if (seen.has(state)) return
    seen.add(state)
    await phone.shot(`${name}-${state}`)
    await phone.checkTargets(`${name} ${state}`)
  }
  for (let turn = 0; turn < 20; turn++) {
    const save = page.getByRole('button', { name: 'Save', exact: true })
    const check = page.getByTestId('check-card')
    const pad = page.getByTestId('number-pad')
    const dukes = page.getByText('Choose Duke', { exact: true }).filter({ visible: true })
    const reading = page.getByText('Reading the cards', { exact: true })
    await reading.waitFor({ state: 'hidden' })
    await save.or(check).or(pad).or(dukes).first().waitFor()
    if (await save.isVisible()) return shoot('ready')
    if (await dukes.isVisible()) {
      await shoot('duke')
      await phone.tap(new RegExp(`^${cards.find((card) => card.slug === duke).name}`))
    } else if (await check.isVisible()) {
      await shoot('check')
      // The highlighted answer is the number the reader saw.
      const title = await check.getByRole('heading').innerText()
      const stack = STACKS.find(([card]) => title.includes(card))
      await phone.tap(String(stack ? stack[1] : /^Yes/))
      await check.getByText(title, { exact: true }).waitFor({ state: 'hidden' })
    } else {
      await shoot('numbers')
      if (noneLeft && (await phone.button('None left').isVisible())) {
        await phone.tap('None left')
        continue
      }
      const heading = (await pad.getByRole('heading').innerText()).replace('How many: ', '')
      const key = Object.keys(labels).find((item) => heading.startsWith(labels[item]))
      assert.ok(key in numbers, `${name}: asked for ${heading}`)
      await phone.tap(`${heading} ${numbers[key]}`)
    }
  }
  throw new Error(`${name}: never ready to save`)
}

const results = []
const report = (title, phone, note = '') =>
  results.push({
    case: title,
    phone: phone.label,
    'in the app': phone.taps,
    camera: phone.camera,
    total: phone.taps + phone.camera,
    note,
  })

// ---------------------------------------------------------------- stories

/** One player, own phone, from the score sheet to a saved score. */
function photoStory(name, label) {
  return async () => {
    const story = CASES[name]
    const table = await createTable()
    readerSays(table, story.reading, name === 'typical' ? 2500 : 0)
    const phone = await openPhone(label, table)
    phone.prefix = label === 'iPhone 15' ? 'iphone-' : 'pixel-'
    await phone.openScore()
    if (name === 'everything') await phone.shot('score-entry')
    await phone.photograph('Photograph my cards')
    await phone.page.getByTestId('photo-permission').waitFor()
    if (name === 'everything') await phone.shot('permission')
    await phone.tap('Send photos')
    if (name === 'typical') {
      await phone.page.getByText('Reading the cards').waitFor()
      await phone.page.waitForTimeout(1100)
      await phone.shot('reading')
    }
    await answerAll(phone, story, name)
    await phone.tap('Save')
    await phone.page.getByText('Everyone at the table can see this score.').waitFor()
    if (name === 'everything') await phone.shot('saved')
    const [row] = await rows(table)
    assert.equal(row.duke_slug, story.duke)
    for (const [key, value] of Object.entries({ ...story.reading.tokens, ...story.numbers })) {
      if (['gold', 'fight', 'magic', 'vp'].includes(key) && value !== null) {
        assert.equal(row.inputs[key], value, `${name}: ${key}`)
      }
    }
    const taps = phone.taps + phone.camera
    assert.ok(taps - 1 <= (story.most ?? 9), `${name}: ${taps - 1} taps (${phone.log})`)
    report(story.title, phone, `${taps - 1} after the first time; score ${row.score_total}`)
    if (phone.small) console.log(`${label} ${name}: small targets: ${phone.small.join(', ')}`)
    await phone.context.close()
  }
}

/** The photo cannot be read: the reader is not set up. Everything by hand. */
async function manualStory() {
  const table = await createTable()
  answers.set(table.id, async () => ({
    status: 503,
    json: { error: { code: 'not_configured', message: 'Photo scoring is not switched on yet.' } },
  }))
  const phone = await openPhone('iPhone 15', table)
  phone.prefix = 'iphone-'
  await phone.openScore()
  await phone.photograph('Photograph my cards')
  await phone.tap('Send photos')
  await phone.button('Type it in').waitFor()
  await phone.shot('not-configured')
  await phone.tap('Type it in')
  await phone.tap(/^Waybright/)
  const { page } = phone
  const pad = page.getByTestId('number-pad')
  await pad.waitFor()
  let numbers = 0
  while (await pad.isVisible()) {
    if (numbers === 2) await phone.shot('type-it-in')
    const heading = (await pad.getByRole('heading').innerText()).replace('How many: ', '')
    await phone.tap(`${heading} ${numbers % 9}`)
    numbers++
    await page.waitForTimeout(60)
  }
  await phone.tap('Save')
  await page.getByText('Everyone at the table can see this score.').waitFor()
  assert.equal((await rows(table)).length, 1)
  report(`Photo reader switched off: ${numbers} numbers by hand`, phone)
  await phone.context.close()
}

/** "Type counts instead" sends nothing and asks again next time. */
async function declineStory() {
  const table = await createTable()
  let sent = 0
  answers.set(table.id, async () => {
    sent++
    return { json: { readings: [CASES.everything.reading] } }
  })
  const phone = await openPhone('Pixel 7', table)
  await phone.openScore()
  await phone.photograph('Photograph my cards')
  await phone.tap('Type counts instead')
  await phone.page.getByText('Choose Duke').filter({ visible: true }).waitFor()
  await phone.tap(/^Waybright/)
  await phone.page.getByTestId('number-pad').waitFor()
  await phone.page.waitForTimeout(500)
  assert.equal(sent, 0, 'nothing leaves the phone without permission')
  assert.equal(await phone.page.getByText('Photo', { exact: true }).count(), 0, 'the photo is gone')
  await phone.context.close()
}

/** Signal lost before the photo and again at Save, with a restart between. */
async function offlineStory() {
  const table = await createTable()
  readerSays(table, CASES.everything.reading)
  const phone = await openPhone('Pixel 7', table)
  phone.prefix = 'pixel-'
  const { page, context } = phone
  await phone.openScore()
  await page.waitForTimeout(800)
  await context.setOffline(true)
  await phone.photograph('Photograph my cards')
  await phone.tap('Send photos')
  await page.getByText('No connection', { exact: true }).waitFor()
  await phone.shot('photo-offline')
  await context.setOffline(false)
  await answerAll(phone, CASES.everything, 'offline')
  await context.setOffline(true)
  await phone.tap('Save')
  await page.getByText("Saved on this phone, sending when you're back online.").last().waitFor()
  await phone.shot('saved-offline')
  assert.equal((await rows(table)).length, 0, 'nothing is sent yet')
  await page.close()
  await context.setOffline(false)
  const again = await context.newPage()
  await again.goto(web.url)
  for (let wait = 0; wait < 60 && (await rows(table)).length === 0; wait++) await again.waitForTimeout(200)
  assert.equal((await rows(table)).length, 1, 'the score arrives after the browser was closed')
  report('No signal at the photo and at Save, browser closed in between', phone)
  await context.close()
}

/** One phone scores the whole table: the host and three guests. */
async function onePhoneStory() {
  const table = await createTable(['Ana', 'Bruno', 'Cleo'])
  const order = ['everything', 'typical', 'spent', 'everything']
  let turn = 0
  answers.set(table.id, async () => ({
    json: { readings: [CASES[order[turn]].reading] },
    delayMs: 700,
  }))
  const phone = await openPhone('iPhone 15', table)
  phone.prefix = 'iphone-'
  await phone.openScore()
  const from = Date.now()
  await phone.photograph('Photograph my cards')
  await phone.tap('Send photos')
  for (; turn < 4; turn++) {
    await answerAll(phone, CASES[order[turn]], `table-${turn + 1}`)
    await phone.tap('Save')
    if (turn === 3) break
    const next = phone.button(/^Photograph .+'s cards$/)
    await next.waitFor()
    if (turn === 0) await phone.shot('next-player')
    const before = turn
    turn++
    await phone.photograph(/^Photograph .+'s cards$/)
    turn = before
    await phone.page.getByText('Everyone at the table can see this score.').waitFor({ state: 'hidden' })
  }
  await phone.page.getByText('Everyone at the table can see this score.').waitFor()
  await phone.shot('table-done')
  const saved = await rows(table)
  assert.equal(saved.length, 4, 'four scores')
  report('One phone, four players', phone, `${((Date.now() - from) / 1000).toFixed(0)} s by script, reader 0.7 s`)
  await phone.context.close()
}

const stories = {
  'everything-iphone': photoStory('everything', 'iPhone 15'),
  'everything-pixel': photoStory('everything', 'Pixel 7'),
  'typical-iphone': photoStory('typical', 'iPhone 15'),
  'typical-pixel': photoStory('typical', 'Pixel 7'),
  'spent-pixel': photoStory('spent', 'Pixel 7'),
  'hard-iphone': photoStory('hard', 'iPhone 15'),
  manual: manualStory,
  decline: declineStory,
  offline: offlineStory,
  'one-phone': onePhoneStory,
}
const only = options.only?.split(',')
const queue = Object.entries(stories).filter(
  ([name]) => !only || only.some((part) => name.startsWith(part))
)
let failed = 0
await Promise.all(
  Array.from({ length: 4 }, async () => {
    while (queue.length) {
      const [name, story] = queue.shift()
      try {
        await story()
        console.log(`ok ${name}`)
      } catch (error) {
        failed++
        console.error(`FAILED ${name}: ${error.stack}`)
        const page = browser.contexts().at(-1)?.pages().at(-1)
        await page?.screenshot({ path: path.join(shots, `FAILED-${name}.png`) }).catch(() => {})
      }
    }
  })
)

console.table(results)
await browser.close()
await db.end()
gateway.close()
web.close()
if (errors.length) console.error(`Page errors:\n${[...new Set(errors)].join('\n')}`)
console.log(`${failed ? 'FAILED' : 'PASSED'} in ${((Date.now() - started) / 1000).toFixed(0)} s. Pictures: ${shots}`)
process.exitCode = failed || errors.length ? 1 : 0

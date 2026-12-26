#!/usr/bin/env node
/**
 * A game night against a real local backend: one registered host, three
 * signed-out phones, the exported web app, real Postgres with row-level
 * security, real sign-in, real live updates.
 *
 *   node scripts/e2e/table-journey.mjs --part=join     time from scan to seat
 *   node scripts/e2e/table-journey.mjs --part=score    four players score, host finishes
 *   node scripts/e2e/table-journey.mjs --part=offline  signal lost around Save
 *   node scripts/e2e/table-journey.mjs --part=scan     card photos, with canned readings
 *   node scripts/e2e/table-journey.mjs                 all of them, side by side
 *
 * Options: --stack=name --runs=20 --network=4mbps|1.6mbps|none --cpu=4
 *          --at-once=2 --reading-ms=4000 --build=stale-ok --shots=dir --headed --json=file
 *
 * Emulated phones in desktop Chromium. See docs/e2e.md for what that proves.
 */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

import { cards } from '../../data/cards.ts'
import { calculateTotalScore, createEmptyInputs } from '../../lib/scoring.ts'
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
const PARTS = ['join', 'score', 'offline', 'scan']

const NETWORKS = {
  '4mbps': { latency: 100, down: 4, up: 1.5 },
  '1.6mbps': { latency: 150, down: 1.6, up: 0.75 },
}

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

// ---------------------------------------------------------------- set-up

const log = (...args) => console.log(`[${options.part}]`, ...args)

async function openWorld() {
  const { chromium, devices } = loadPlaywright()
  const [info, dir] = await Promise.all([
    ensureStack(options.stack || 'main', { log }),
    ensureWebBuild({ allowStale: options.build === 'stale-ok', log }),
  ])
  const gateway = await startGateway(info)
  const web = await startWebServer(dir, { supabaseUrl: gateway.url })
  // No name resolves except this machine, so nothing real can be reached. This
  // is done here and not with page.route, which would switch off the cache.
  const browser = await chromium.launch({
    headless: !options.headed,
    args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1'],
  })
  const db = await connectDb(info)
  const shots = path.resolve(options.shots || path.join(stateDir, 'shots', options.part))
  await mkdir(shots, { recursive: true })

  const world = {
    gateway,
    web,
    browser,
    db,
    shots,
    phones: [
      { label: 'iPhone 15', device: devices['iPhone 15'] },
      { label: 'Pixel 7', device: devices['Pixel 7'] },
      { label: 'iPhone SE', device: devices['iPhone SE'] },
    ],
    blocked: [],
    close: async () => {
      await browser.close()
      await db.end()
      gateway.close()
      web.close()
    },
  }
  return world
}

let userCount = 0

async function registerHost(world, name = 'Hanna') {
  const email = `host-${process.pid}-${Date.now()}-${userCount++}@example.test`
  const password = 'correct horse battery'
  const client = createClient(world.gateway.url, publishableKey, {
    auth: { persistSession: false },
  })
  const { data, error } = await client.auth.signUp({
    email,
    password,
    options: { data: { display_name: name } },
  })
  assert.ifError(error)
  // Without a Player ID the first sign-in asks for one.
  const profile = await client
    .from('profiles')
    .update({ public_player_id: `HOST${Date.now() % 1e7}${userCount}` })
    .eq('id', data.user.id)
  assert.ifError(profile.error)
  return { client, email, password, id: data.user.id, name }
}

/** What the Create Game screen writes, without the screen. */
async function createTableByApi(host, players = 4) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const code = Array.from({ length: 6 }, () => alphabet[Math.floor(Math.random() * 32)]).join('')
  const { data, error } = await host.client
    .from('game_sessions')
    .insert({ created_by: host.id, expected_player_count: players, join_code: code })
    .select()
    .single()
  assert.ifError(error)
  const seat = await host.client
    .from('session_players')
    .insert({ session_id: data.id, user_id: host.id })
  assert.ifError(seat.error)
  return { id: data.id, code }
}

/** A separate browser profile that may only reach this test's own servers. */
async function openPhone(world, { label, device }, { network, cpu, name } = {}) {
  const context = await world.browser.newContext({ ...device, defaultBrowserType: undefined })
  const allowed = new Set([new URL(world.web.url).host, new URL(world.gateway.url).host])
  context.on('request', (request) => {
    const url = new URL(request.url())
    if (/^https?:$/.test(url.protocol) && !allowed.has(url.host)) world.blocked.push(url.href)
  })
  await context.addInitScript(() => {
    window.__touches = 0
    window.__keys = 0
    addEventListener('touchstart', (event) => event.isTrusted && window.__touches++, true)
    addEventListener('keydown', (event) => event.isTrusted && window.__keys++, true)
  })
  const page = await context.newPage()
  page.setDefaultTimeout(20_000)
  const phone = { label: name ? `${name} (${label})` : label, name, context, page, errors: [] }
  page.on('pageerror', (error) => phone.errors.push(`uncaught: ${error.message}`))
  page.on('console', (message) => {
    if (message.type() === 'error') phone.errors.push(message.text().slice(0, 300))
  })
  const cdp = await context.newCDPSession(page)
  if (network && NETWORKS[network]) {
    const { latency, down, up } = NETWORKS[network]
    await cdp.send('Network.enable')
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency,
      downloadThroughput: (down * 1e6) / 8,
      uploadThroughput: (up * 1e6) / 8,
    })
  }
  if (cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu })
  phone.shot = (file) =>
    page.screenshot({ path: path.join(world.shots, `${file}.png`) }).catch(() => {})
  return phone
}

const touches = (phone) => phone.page.evaluate(() => [window.__touches, window.__keys])

async function countTaps(phone, work) {
  const [taps, keys] = await touches(phone)
  await work()
  const [tapsAfter, keysAfter] = await touches(phone)
  return { taps: tapsAfter - taps, keys: keysAfter - keys }
}

/** Names the phone and keeps a picture when a step fails. */
async function step(phone, title, work) {
  try {
    return await work()
  } catch (error) {
    const file = `FAILED-${phone.name ?? phone.label}-${title}`.replace(/[^\w-]+/g, '-')
    await phone.shot(file)
    error.message = `${phone.label}: ${title}: ${error.message}\n  at ${phone.page.url()}, picture ${file}.png` +
      phone.errors.slice(-4).map((line) => `\n  console: ${line}`).join('')
    throw error
  }
}

const button = (page, name) => page.getByRole('button', { name, exact: typeof name === 'string' })
const tapText = (page, text) => page.getByText(text, { exact: true }).last().tap()

// ---------------------------------------------------------------- joining

/** Resolves when a finger on the first duke would pick that duke. */
const waitForUsableSeat = (page) =>
  page.waitForFunction(
    (names) => {
      if (!location.pathname.startsWith('/score')) return false
      for (const tile of document.querySelectorAll('[aria-label]')) {
        if (!names.includes(tile.getAttribute('aria-label').split('.')[0])) continue
        const box = tile.getBoundingClientRect()
        const x = box.left + box.width / 2
        // The first tile may start below the fold on a small phone; the
        // player scrolls to it, so only what covers it matters.
        const y = Math.min(box.top + box.height / 2, innerHeight - 4)
        if (box.top > innerHeight) return !tile.closest('[style*="pointer-events: none"]')
        const hit = document.elementFromPoint(x, y)
        return Boolean(hit && (tile.contains(hit) || hit.contains(tile)))
      }
      return false
    },
    cards.map((card) => card.name),
    { polling: 50, timeout: 60_000 }
  )

async function waitForReaction(page, nameField) {
  let shownSince = null
  for (;;) {
    if (page.url().includes('/score')) return true
    if (await page.getByRole('alert').first().isVisible()) return true
    if (!(await nameField.isVisible())) shownSince = null
    else if (shownSince === null) shownSince = performance.now()
    else if (performance.now() - shownSince > 1500) return false
    await sleep(50)
  }
}

/**
 * Opens the link from the QR code, types the name and taps Join.
 *
 * An impatient player starts as soon as the field is on screen, often before
 * the scripts have loaded. Letters or taps that the page loses are counted and
 * done again, as a person would. A patient one waits until the page is ready.
 */
async function scanAndJoin(world, phone, table, { patient = false } = {}) {
  const { page } = phone
  const started = performance.now()
  await page.goto(`${world.web.url}/join/${table.code}`, { waitUntil: 'commit' })

  const nameField = page.getByPlaceholder(/first name/i)
  await step(phone, 'name field', () => nameField.waitFor())
  const formShown = performance.now() - started
  if (patient) {
    await page.waitForFunction(() => window.__joinPage?.onAction)
    await sleep(500)
  }

  let lostNames = 0
  let lostTaps = 0
  const typed = async () =>
    (await nameField.inputValue({ timeout: 1000 }).catch(() => null)) === phone.name
  await step(phone, 'name and join', async () => {
    for (let attempt = 0; ; attempt++) {
      assert.ok(attempt < 6, 'the form reacts within 6 tries')
      if (!(await typed())) {
        await nameField.tap()
        await page.keyboard.type(phone.name, { delay: 30 })
        if (!(await typed())) {
          lostNames++
          await nameField.fill('').catch(() => {})
          continue
        }
      }
      await button(page, /^join game$/i).tap()
      // The form also blinks away while the page starts, so only a form that
      // is still there 1.5 s later means that the tap was lost.
      const reacted = await waitForReaction(page, nameField)
      if (reacted) return
      lostTaps++
    }
  })
  await step(phone, 'seat', () => waitForUsableSeat(page))
  return { formShown, seated: performance.now() - started, lostNames, lostTaps }
}

const percentile = (values, p) => {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)]
}
const seconds = (ms) => (ms / 1000).toFixed(2)
const spread = (values) =>
  `median ${seconds(percentile(values, 50))} s, 95th ${seconds(percentile(values, 95))} s, worst ${seconds(Math.max(...values))} s`

async function partJoin(world, results) {
  const runs = Number(options.runs ?? 20)
  const network = options.network ?? '4mbps'
  const cpu = Number(options.cpu ?? 4)
  const atOnce = Number(options['at-once'] ?? 2)
  const host = await registerHost(world)
  const samples = []
  const failures = []

  // Each table takes three phones, like the game night this models.
  const tables = await Promise.all(
    Array.from({ length: Math.ceil(runs / 3) }, () => createTableByApi(host))
  )

  let next = 0
  await Promise.all(
    Array.from({ length: atOnce }, async () => {
      while (next < runs) {
        const run = next++
        const table = tables[Math.floor(run / 3)]
        const phone = await openPhone(world, world.phones[run % 3], {
          network,
          cpu,
          name: `P${run + 1}`,
        })
        try {
          const first = await scanAndJoin(world, phone, table)

          // Scanning again must give the same seat, without asking the name.
          const again = performance.now()
          await phone.page.goto(`${world.web.url}/join/${table.code}`, { waitUntil: 'commit' })
          await step(phone, 'same seat after a second scan', () => waitForUsableSeat(phone.page))
          samples.push({
            name: phone.name,
            phone: phone.label,
            ...first,
            rescan: performance.now() - again,
            errors: phone.errors,
          })
          if (run < 3) await phone.shot(`seated-${run + 1}`)
        } catch (error) {
          failures.push(error.message)
          log(`run ${run + 1} FAILED: ${error.message}`)
        } finally {
          await phone.context.close()
        }
      }
    })
  )

  const seated = samples.map((sample) => sample.seated)
  log(`${samples.length}/${runs} joined. ${network}, CPU ${cpu}x slower, ${atOnce} at once.`)
  if (seated.length) {
    log(`scan to name field: ${spread(samples.map((sample) => sample.formShown))}`)
    log(`scan to usable seat, name typed at once: ${spread(seated)}`)
    log(`second scan to seat: ${spread(samples.map((sample) => sample.rescan))}`)
  }

  const { rows } = await world.db.query(
    `select p.display_name as name
       from session_players sp join profiles p on p.id = sp.user_id
      where sp.session_id = any($1) and sp.user_id <> $2`,
    [tables.map((table) => table.id), host.id]
  )
  const expected = samples.map((sample) => sample.name)
  const wrongNames = rows.map((row) => row.name).filter((name) => !expected.includes(name))
  const sum = (key) => samples.reduce((total, sample) => total + sample[key], 0)
  log(`database: ${rows.length} seats for ${samples.length} players`)
  log(`page lost: ${sum('lostNames')} typed names, ${sum('lostTaps')} taps on Join; ` +
    `${wrongNames.length} players seated under another name`)

  Object.assign(results, { network, cpu, atOnce, runs, samples, failures, wrongNames })
  assert.deepEqual(failures, [], 'every phone gets a seat')
  assert.equal(rows.length, samples.length, 'one seat per player, none twice')
  assert.ok(percentile(seated, 95) < 10_000, '95 of 100 joins take under 10 s')
  assert.deepEqual(wrongNames, [], 'everyone is seated under the name they typed')
  assert.equal(sum('lostNames') + sum('lostTaps'), 0, 'no typed name and no tap is lost')
}

// ---------------------------------------------------------------- scoring

/** Labels on the score screen, read from the source so they stay in step. */
async function readStatLabels() {
  const source = await readFile(path.join(repoRoot, 'data/statMeta.ts'), 'utf8')
  const labels = {}
  for (const [, key, label] of source.matchAll(/key: '(\w+)',\s*label: '([^']+)'/g)) {
    labels[label] = key
  }
  assert.ok(Object.keys(labels).length > 10, 'data/statMeta.ts is readable')
  return labels
}

/** Different, reproducible numbers per player. */
function makeEntry(dukeSlug, seed) {
  const duke = cards.find((card) => card.slug === dukeSlug)
  const inputs = createEmptyInputs()
  let state = seed * 7919 + 17
  for (const key of Object.keys(duke.multipliers)) {
    if (!duke.multipliers[key]) continue
    state = (state * 1103515245 + 12345) % 2147483648
    inputs[key] = 1 + (state % 14)
  }
  if (duke.multipliers.vp) inputs.vp = 31 + (seed % 60)
  return { duke, inputs, total: calculateTotalScore(duke, inputs) }
}

async function pickDuke(phone, duke) {
  await step(phone, `pick ${duke.name}`, async () => {
    await waitForUsableSeat(phone.page)
    await button(phone.page, new RegExp(`^${duke.name}`)).tap()
  })
}

/** Types every number the duke scores into its row, one tap per row. */
async function typeNumbers(phone, entry, labels) {
  const { page } = phone
  const fields = page.getByRole('textbox')
  const scored = Object.keys(entry.duke.multipliers).filter((key) => entry.duke.multipliers[key])
  await step(phone, 'score rows', () => fields.first().waitFor())
  const names = await fields.evaluateAll((nodes) => nodes.map((node) => node.getAttribute('aria-label')))
  assert.deepEqual(
    names.map((name) => labels[name]).sort(),
    [...scored].sort(),
    `${entry.duke.name}: the sheet has exactly the rows the duke scores (${names})`
  )
  // Filling in works even when a row is drawn badly, so look at that too.
  const rows = await page.evaluate(
    (labels) =>
      labels.map((label) => {
        const more = document.querySelector(`[aria-label="${label}: one more"]`).getBoundingClientRect()
        const less = document.querySelector(`[aria-label="${label}: one less"]`).getBoundingClientRect()
        const title = [...document.querySelectorAll('div')].find(
          (node) => !node.children.length && node.textContent === label
        )
        return {
          label,
          // On the narrowest phones the buttons sit below the label.
          bad:
            more.right > innerWidth ||
            (title &&
              title.getBoundingClientRect().right > less.left &&
              title.getBoundingClientRect().bottom > less.top),
          cut: Boolean(title && title.scrollWidth > title.clientWidth),
        }
      }),
    names
  )
  const say = (row) => `${phone.label}: ${row.label}`
  phone.badRows = rows.filter((row) => row.bad).map(say)
  phone.cutLabels = rows.filter((row) => row.cut).map(say)
  for (const name of names) {
    await step(phone, `${name} = ${entry.inputs[labels[name]]}`, async () => {
      const field = page.getByRole('textbox', { name, exact: true })
      const digits = String(entry.inputs[labels[name]])
      await field.tap()
      // About as fast as a keyboard slides in. The old number is selected a
      // moment after the tap, and that swallows a digit typed at once.
      await sleep(250)
      await page.keyboard.type(digits)
      assert.equal(await field.inputValue(), digits, 'the field shows what was typed')
    })
  }
  // Leaving the last field stores it, like closing the keyboard does.
  await page.evaluate(() => document.activeElement?.blur())
}

const saveButton = (page) => page.getByText('Save & Compare', { exact: true })

async function readTotalOnScreen(page) {
  const text = await page.getByText('Total Score', { exact: true }).locator('xpath=..').innerText()
  return Number(/Total Score\s*(\d+)/i.exec(text)?.[1])
}

async function readSeatRow(world, sessionId, playerName) {
  const { rows } = await world.db.query(
    `select ss.*, p.display_name from session_scores ss join profiles p on p.id = ss.owner_user_id
      where ss.session_id = $1 and p.display_name = $2`,
    [sessionId, playerName]
  )
  assert.ok(rows.length <= 1, `${playerName} has one score row, not ${rows.length}`)
  return rows[0] ?? null
}

function assertSaved(row, entry, who) {
  assert.ok(row, `${who}: the score reached the database`)
  assert.equal(row.duke_slug, entry.duke.slug, `${who}: duke`)
  assert.equal(row.score_total, entry.total, `${who}: total`)
  const stored = Object.fromEntries(Object.entries(row.inputs).filter(([, value]) => value))
  const entered = Object.fromEntries(Object.entries(entry.inputs).filter(([, value]) => value))
  assert.deepEqual(stored, entered, `${who}: every number`)
}

async function waitForRow(world, sessionId, name, ready, timeoutMs = 30_000) {
  const started = Date.now()
  let row = null
  while (Date.now() - started < timeoutMs) {
    row = await readSeatRow(world, sessionId, name)
    if (row && ready(row)) return { row, ms: Date.now() - started }
    await sleep(100)
  }
  throw new Error(`${name}: the row did not get there in ${timeoutMs / 1000} s: ${JSON.stringify(row)}`)
}

async function signInThroughTheScreen(world, phone, host) {
  const { page } = phone
  await page.goto(`${world.web.url}/login`)
  await step(phone, 'sign in', async () => {
    const fields = page.locator('input')
    await fields.first().waitFor()
    await page.waitForLoadState('networkidle')
    await fields.nth(0).fill(host.email)
    await fields.nth(1).fill(host.password)
    await tapText(page, 'Login')
    await page.waitForURL(/create-session/)
  })
}

async function createTableThroughTheScreen(world, phone, players) {
  const { page } = phone
  return step(phone, 'create a table', async () => {
    await page.getByText('Expected Players', { exact: true }).waitFor()
    await page.getByText(String(players), { exact: true }).first().tap()
    await page.getByText('Create Game', { exact: true }).tap()
    await page.waitForURL(/duke-select/)
    const url = new URL(page.url())
    return { id: url.searchParams.get('sessionId'), code: url.searchParams.get('joinCode') }
  })
}

/** Compares the code on screen, square by square, with the one we expect. */
async function checkQrCode(world, phone, table) {
  const { page } = phone
  const { PNG } = require('pngjs')
  const QRCode = require('qrcode')
  const expected = `${world.web.url}/join/${table.code}`
  await step(phone, 'QR code', async () => {
    await page.goto(`${world.web.url}/create-session`)
    await button(page, 'Show join QR code').first().tap()
    const code = page.getByText('Scan To Join', { exact: true }).locator('xpath=..').locator('svg').first()
    await code.waitFor()
    await sleep(500)
    await phone.shot('qr-code')
    const png = PNG.sync.read(await code.screenshot())
    const { modules } = QRCode.create(expected, { errorCorrectionLevel: 'M' })
    const cell = png.width / modules.size
    let wrong = 0
    for (let row = 0; row < modules.size; row++) {
      for (let column = 0; column < modules.size; column++) {
        const x = Math.floor((column + 0.5) * cell)
        const y = Math.floor((row + 0.5) * cell)
        const dark = png.data[(y * png.width + x) * 4] < 128
        if (dark !== Boolean(modules.get(row, column))) wrong++
      }
    }
    assert.equal(wrong, 0, `the QR code opens ${expected}`)
    await button(page, 'Close QR code').tap()
  })
}

async function seatPlayers(world, table, conditions = {}) {
  const names = ['Ana', 'Bruno', 'Cleo']
  return Promise.all(
    names.map(async (name, index) => {
      const phone = await openPhone(world, world.phones[index], { ...conditions, name })
      phone.join = await scanAndJoin(world, phone, table, { patient: true })
      return phone
    })
  )
}

const DUKES = [
  'aguilar_the_gilded_knight',
  'waybright_the_wise',
  'mico_the_monster_slayer',
  'high_priestess_marianna',
]

/** One entry per player, no two totals alike: ties have their own screen. */
function makeEntries(phones) {
  const totals = new Set()
  return phones.map((phone, index) => {
    for (let seed = index + 1; ; seed += 10) {
      const entry = { ...makeEntry(DUKES[index], seed), name: phone.name }
      if (totals.has(entry.total)) continue
      totals.add(entry.total)
      return entry
    }
  })
}

async function finishGame(world, hostPhone, table) {
  const { page } = hostPhone
  await step(hostPhone, 'finish the game', async () => {
    if (!page.url().includes('/compare')) {
      await page.goto(`${world.web.url}/compare?sessionId=${table.id}&joinCode=${table.code}`)
    }
    const finish = page.getByText('Finish Game', { exact: true })
    await finish.waitFor()
    await page.waitForFunction(() => {
      const label = [...document.querySelectorAll('*')].find(
        (node) => node.children.length === 0 && node.textContent === 'Finish Game'
      )
      return label && !label.closest('[aria-disabled="true"]')
    })
    await finish.tap()
    await page.getByText(/^Finish( Game)?$/).last().waitFor()
    await sleep(300)
    await hostPhone.shot('finish-dialog')
    await page.getByText(/^Finish( Game)?$/).last().tap()
    await page.waitForURL(/victory/)
  })
}

async function checkResults(world, table, entries, phones) {
  const ranking = [...entries].sort((a, b) => b.total - a.total)
  for (const [index, entry] of ranking.entries()) {
    const row = await readSeatRow(world, table.id, entry.name)
    assertSaved(row, entry, entry.name)
    assert.equal(row.game_locked, true, `${entry.name}: locked`)
    assert.equal(row.placement, index + 1, `${entry.name}: place`)
    assert.equal(row.is_winner, index === 0, `${entry.name}: winner flag`)
  }

  await Promise.all(
    phones.map((phone) =>
      step(phone, 'sees the result', async () => {
        await phone.page.waitForURL(/victory/, { timeout: 15_000 })
        await phone.page.getByText('Final Leaderboard', { exact: true }).waitFor()
        const text = await phone.page.locator('body').innerText()
        for (const entry of entries) {
          assert.ok(text.includes(entry.name), `shows ${entry.name}`)
          assert.ok(text.includes(String(entry.total)), `shows ${entry.name}'s ${entry.total}`)
        }
        await phone.shot(`result-${phone.name}`)
      })
    )
  )
}

async function partScore(world, results) {
  const labels = await readStatLabels()
  const host = await registerHost(world)
  const hostPhone = await openPhone(world, world.phones[1], { name: host.name })
  await signInThroughTheScreen(world, hostPhone, host)
  const table = await createTableThroughTheScreen(world, hostPhone, 4)
  log(`table ${table.code} created on the host's phone`)
  await checkQrCode(world, hostPhone, table)
  log('the QR code holds the join link')

  const guests = await seatPlayers(world, table)
  log('three signed-out phones seated')
  await hostPhone.page.goto(`${world.web.url}/score?sessionId=${table.id}&joinCode=${table.code}`)

  const players = [hostPhone, ...guests]
  const entries = makeEntries(players)

  const scoring = await Promise.all(
    players.map(async (phone, index) => {
      const entry = entries[index]
      const started = performance.now()
      const counted = await countTaps(phone, async () => {
        await pickDuke(phone, entry.duke)
        await typeNumbers(phone, entry, labels)
        assert.equal(await readTotalOnScreen(phone.page), entry.total, `${entry.name}: total on screen`)
        await phone.shot(`scored-${entry.name}`)
        await step(phone, 'save', async () => {
          await saveButton(phone.page).tap()
          await phone.page.waitForURL(/compare/)
        })
      })
      const numbers = Object.values(entry.inputs).filter(Boolean).length
      return { name: entry.name, duke: entry.duke.name, numbers, ...counted, ms: performance.now() - started }
    })
  )
  for (const line of scoring) {
    log(`${line.name}, ${line.duke}: ${line.numbers} numbers by hand in ${line.taps} taps and ${line.keys} digits`)
  }

  for (const entry of entries) {
    assertSaved(await readSeatRow(world, table.id, entry.name), entry, entry.name)
  }
  log('all four rows match what was entered')

  await finishGame(world, hostPhone, table)
  const finished = performance.now()
  await checkResults(world, table, entries, players)
  log(`everyone sees the result; the last phone ${seconds(performance.now() - finished)} s after the host`)
  const badRows = players.flatMap((phone) => phone.badRows)
  log(`score rows drawn over their label or off the screen: ${badRows.length}`)
  const cutLabels = players.flatMap((phone) => phone.cutLabels)
  if (cutLabels.length) log(`labels cut off with "...": ${cutLabels.join(', ')}`)
  Object.assign(results, {
    scoring,
    badRows,
    cutLabels,
    errors: Object.fromEntries(players.map((phone) => [phone.name, phone.errors])),
  })
  assert.deepEqual(badRows, [], 'every row shows its label and both buttons')
}

// ---------------------------------------------------------------- offline

async function partOffline(world, results) {
  const labels = await readStatLabels()
  const host = await registerHost(world)
  const table = await createTableByApi(host)
  const guests = await seatPlayers(world, table)
  const [ana, bruno, cleo] = guests
  const entries = makeEntries(guests)

  const enter = async (phone, entry) => {
    await pickDuke(phone, entry.duke)
    await typeNumbers(phone, entry, labels)
  }

  // Ana: no signal when she taps Save, back a few seconds later.
  const anaStory = async () => {
    await enter(ana, entries[0])
    await sleep(1500)
    await ana.context.setOffline(true)
    await step(ana, 'save without signal', async () => {
      await saveButton(ana.page).tap()
      await ana.page.getByText('Saved on this phone', { exact: true }).first().waitFor()
    })
    await ana.shot('offline-kept')
    const before = await readSeatRow(world, table.id, 'Ana')
    assert.ok(!before?.duke_slug, 'nothing reached the table while offline')
    await sleep(3000)
    await ana.context.setOffline(false)
    const { ms } = await waitForRow(world, table.id, 'Ana', (row) => row.duke_slug)
    log(`Ana: saved offline, at the table ${seconds(ms)} s after the signal came back, no tap`)
    results.reconnectMs = ms
  }

  // Bruno: saves offline, closes the browser, and opens the link later.
  const brunoStory = async () => {
    await enter(bruno, entries[1])
    await sleep(1500)
    await bruno.context.setOffline(true)
    await step(bruno, 'save, then close', async () => {
      await saveButton(bruno.page).tap()
      await bruno.page.getByText('Saved on this phone', { exact: true }).first().waitFor()
      await bruno.page.close()
    })
    await bruno.context.setOffline(false)
    await sleep(2000)
    assert.ok(!(await readSeatRow(world, table.id, 'Bruno'))?.duke_slug, 'a closed browser sends nothing')
    bruno.page = await bruno.context.newPage()
    const started = Date.now()
    await bruno.page.goto(`${world.web.url}/join/${table.code}`)
    await waitForRow(world, table.id, 'Bruno', (row) => row.duke_slug)
    log(`Bruno: closed the browser offline, sent ${seconds(Date.now() - started)} s after opening the link again`)
    results.reopenMs = Date.now() - started
  }

  // Cleo: the server gets the score but its answer is lost.
  const cleoStory = async () => {
    await enter(cleo, entries[2])
    await sleep(1500)
    let dropped = 0
    world.gateway.dropReply = (request) => {
      if (dropped || !/session_scores/.test(request.url)) return false
      if (!['POST', 'PATCH'].includes(request.method)) return false
      if (request.headers['x-e2e-client'] !== 'cleo') return false
      dropped++
      return true
    }
    await cleo.context.setExtraHTTPHeaders({ 'x-e2e-client': 'cleo' })
    await step(cleo, 'save with a lost answer', async () => {
      await saveButton(cleo.page).tap()
      await cleo.page.waitForURL(/compare/, { timeout: 30_000 })
    })
    assert.equal(dropped, 1, 'one answer was dropped')
    log('Cleo: one answer lost on the way back, still one correct row')
  }

  await anaStory()
  await brunoStory()
  await cleoStory()

  for (const entry of entries) {
    assertSaved(await readSeatRow(world, table.id, entry.name), entry, entry.name)
  }
  log('all three rows match what was entered')
  results.errors = Object.fromEntries(guests.map((phone) => [phone.name, phone.errors]))
}

// ---------------------------------------------------------------- photos

/**
 * The reader is a stub: its canned answers go through the app's own
 * validation, so this tests everything around the reading, not the reading.
 */
async function partScan(world, results) {
  const { modelCard, none, SIZE, tableOutput } = await import('../../lib/scan/fixtures.js')
  const { validateReading } = await import('../../supabase/functions/_shared/tableau/validate.ts')
  const readingMs = Number(options['reading-ms'] ?? 4000)
  const picture = path.join(repoRoot, 'assets/cards/daniela_the_huntress.webp')

  const doubtful = tableOutput()
  doubtful.cards[1].unsure = ['count'] // 2 Rogues, two shadow symbols
  doubtful.cards[1].doubt = 'Lower cards hidden'
  doubtful.tokens = doubtful.tokens.filter((token) => token.kind !== 'fight')

  // Counted by hand from lib/scan/fixtures.js for Waryn, Lord of Rogues.
  const waryn = cards.find((card) => card.slug === 'waryn_lord_of_rogues')
  const base = { gold: 5, magic: 2, vp: 7, hammer: 5, key: 3, monsterPoints: 7, domainPoints: 5 }
  const plans = {
    // Everything readable, duke in the picture.
    Ana: { answers: [{ outputs: [tableOutput()] }], inputs: base, total: 32 },
    // One doubt, and no fight tokens in the picture: the player says 1.
    Bruno: { answers: [{ outputs: [doubtful] }], inputs: { ...base, fight: 1 }, pad: 1, total: 32 },
    // Too busy at first, then a table with one more monster of 3 points.
    Cleo: {
      answers: [
        { status: 503, json: { error: { code: 'busy', message: 'Too many photos right now.' } } },
        {
          outputs: [
            {
              ...tableOutput(),
              cards: [
                ...tableOutput().cards,
                modelCard('monster', 'Goblin Bomber', 1, {
                  box: [600, 0, 700, 140],
                  symbols: none,
                  points: 3,
                  monster_type: 'warden',
                }),
              ],
            },
          ],
        },
      ],
      inputs: { ...base, monsterPoints: 10 },
      total: 35,
    },
  }

  const names = new Map()
  const uploads = []
  world.gateway.handlers['read-tableau'] = async ({ body, bytes, headers }) => {
    const token = headers.authorization?.split(' ')[1] ?? ''
    const user = JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString() || '{}')
    if (!user.sub) return { status: 401, json: { error: { code: 'not_signed_in', message: '' } } }
    if (!names.has(user.sub)) {
      const { rows } = await world.db.query('select display_name from profiles where id = $1', [user.sub])
      names.set(user.sub, rows[0].display_name)
    }
    const name = names.get(user.sub)
    const answer = plans[name].answers.shift()
    assert.ok(answer, `${name}: no more readings asked for than needed`)
    uploads.push({ name, bytes, photos: body.photos.map((photo) => photo.mediaType) })
    if (answer.status) return { status: answer.status, json: answer.json, delayMs: 300 }
    return {
      status: 200,
      json: { readings: answer.outputs.map((output) => validateReading(output, SIZE)) },
      delayMs: readingMs,
    }
  }

  const host = await registerHost(world)
  const table = await createTableByApi(host)
  const guests = await seatPlayers(world, table)

  const stories = await Promise.all(
    guests.map(async (phone) => {
      const { page } = phone
      const plan = plans[phone.name]
      const did = []
      const started = performance.now()
      const counted = await countTaps(phone, async () => {
        const chooser = page.waitForEvent('filechooser')
        await step(phone, 'open the camera', () => button(page, 'Photograph my cards').tap())
        await (await chooser).setFiles(picture)
        await step(phone, 'photo screen', () => page.waitForURL(/\/scan/))

        const card = page.getByTestId('check-card')
        const pad = page.getByTestId('number-pad')
        const next = {
          send: button(page, 'Send photos'),
          retry: button(page, 'Try again'),
          duke: button(page, new RegExp(`^${waryn.name}`)),
          check: card,
          pad,
          save: button(page, 'Save'),
        }
        for (let turn = 0; ; turn++) {
          assert.ok(turn < 15, `${phone.name}: done within 15 steps (${did})`)
          const kind = await step(phone, `after ${did.at(-1) ?? 'photo'}`, () =>
            Promise.any(
              Object.entries(next).map(([name, locator]) =>
                locator.first().waitFor({ timeout: 30_000 }).then(() => name)
              )
            )
          )
          // The number pad is also offered while the photo is being read.
          if (kind === 'pad') {
            await sleep(300)
            if (!(await pad.getByText('Not seen in the photo', { exact: true }).isVisible())) {
              turn--
              continue
            }
          }
          did.push(kind)
          await phone.shot(`${phone.name}-${did.length}-${kind}`)
          await step(phone, kind, async () => {
            if (kind === 'check') {
              const question = await card.innerText()
              await card.getByRole('button', { name: '2', exact: true }).tap()
              await page.waitForFunction(
                (before) => document.querySelector('[data-testid=check-card]')?.innerText !== before,
                question
              )
            } else if (kind === 'pad') {
              await pad.getByRole('button', { name: new RegExp(`^[A-Z][a-z]+ ${plan.pad}$`) }).tap()
              await pad.waitFor({ state: 'hidden' })
            } else {
              await next[kind].first().tap()
              await next[kind].first().waitFor({ state: 'hidden' })
            }
          })
          if (kind === 'save') break
        }
        await step(phone, 'saved', () =>
          page.getByText('Everyone at the table can see this score.', { exact: true }).waitFor()
        )
        await phone.shot(`${phone.name}-saved`)
      })
      return { name: phone.name, ...counted, steps: did, ms: performance.now() - started }
    })
  )

  for (const story of stories) {
    log(`${story.name}: ${story.taps} taps on the page (${['photograph', ...story.steps].join(', ')}), ` +
      `${seconds(story.ms)} s with a ${readingMs / 1000} s reader`)
  }
  for (const phone of guests) {
    const plan = plans[phone.name]
    const inputs = { ...createEmptyInputs(), ...plan.inputs }
    assert.equal(calculateTotalScore(waryn, inputs), plan.total, 'the hand-made total is right')
    assertSaved(
      await readSeatRow(world, table.id, phone.name),
      { duke: waryn, inputs, total: plan.total },
      phone.name
    )
  }
  log('all three rows match the photos and answers')
  log(`photos sent: ${uploads.map((u) => `${u.name} ${Math.round(u.bytes / 1024)} KB ${u.photos}`).join(', ')}`)
  Object.assign(results, { readingMs, stories, uploads })
  results.errors = Object.fromEntries(guests.map((phone) => [phone.name, phone.errors]))
  assert.ok(stories.every((story) => story.taps < 10), 'scoring by photo takes under 10 taps')
}

// ---------------------------------------------------------------- running

async function runPart() {
  const started = Date.now()
  const world = await openWorld()
  const results = {
    part: options.part,
    at: new Date().toISOString(),
    machine: `${os.cpus().length} x ${os.cpus()[0].model}`,
    loadAtStart: os.loadavg()[0],
  }
  try {
    await { join: partJoin, score: partScore, offline: partOffline, scan: partScan }[options.part](
      world,
      results
    )
    assert.deepEqual([...new Set(world.blocked)], [], 'the app talks only to the local servers')
    results.passed = true
  } catch (error) {
    results.passed = false
    results.error = error.message
    console.error(`[${options.part}] ${error.message}\n${error.stack.split('\n').filter((l) => /^\s+at /.test(l)).join('\n')}`)
    process.exitCode = 1
  } finally {
    results.seconds = (Date.now() - started) / 1000
    results.loadAtEnd = os.loadavg()[0]
    await world.close()
    const file = path.resolve(options.json || path.join(stateDir, `result-${options.part}.json`))
    await writeFile(file, JSON.stringify(results, null, 2))
    log(`${results.passed ? 'PASSED' : 'FAILED'} in ${results.seconds.toFixed(0)} s. ${file}`)
  }
}

async function runAll() {
  const forwarded = process.argv.slice(2)
  const codes = await Promise.all(
    PARTS.map(
      (part) =>
        new Promise((resolve) => {
          spawn(
            process.execPath,
            [...process.execArgv, fileURLToPath(import.meta.url), `--part=${part}`, ...forwarded],
            { stdio: 'inherit' }
          ).on('exit', (code) => resolve(code ?? 1))
        })
    )
  )
  process.exitCode = Math.max(...codes)
}

if (!options.part) {
  await runAll()
} else if (PARTS.includes(options.part)) {
  await runPart()
} else {
  console.error(`Unknown part "${options.part}". Use one of: ${PARTS.join(', ')}.`)
  process.exitCode = 1
}

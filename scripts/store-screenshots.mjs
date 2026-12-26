#!/usr/bin/env node
/**
 * Captures the store screenshots and the Play feature graphic from the web
 * build, with a made-up game answered from memory. It never reaches a real
 * server: every request to Supabase is answered here.
 *
 *   npm run store:screenshots                 # the normal build
 *   npm run store:screenshots -- --art-free   # the EXPO_PUBLIC_CARD_ART=off build
 *   npm run store:screenshots -- --build=DIR  # reuse an export this script made
 *
 * Writes PNGs without an alpha channel (both stores refuse one) to
 * store/screenshots/<iphone-6.9|android-phone>[-artfree]/. When the UI
 * changes, run it again and look at every picture before uploading.
 */
import { Buffer } from 'node:buffer'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { cards } from '../data/cards.ts'
import { calculateTotalScore } from '../lib/scoring.ts'
import { loadPlaywright } from './store/playwright.mjs'

const root = path.resolve(import.meta.dirname, '..')
const artFree = process.argv.includes('--art-free')
const reuse = process.argv.find((arg) => arg.startsWith('--build='))?.slice('--build='.length)
const suffix = artFree ? '-artfree' : ''
const SUPABASE = 'https://screenshots.invalid'

const DEVICES = [
  // 6.9-inch iPhone, 1320 x 2868. App Store Connect scales it to every other
  // iPhone. No iPad set: ios.supportsTablet is false.
  { name: 'iphone-6.9', width: 440, height: 956, scale: 3 },
  // Google recommends 9:16 at 1080 x 1920 or larger.
  { name: 'android-phone', width: 432, height: 768, scale: 2.5 },
]

// ---------------------------------------------------------------- sample game

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const ME = id(1)
const NOW = '2026-12-20T20:15:00.000Z'
const OPEN = { id: id(100), code: 'KT7M4Q' }
const DONE = { id: id(101), code: 'BRX92D' }

const PLAYERS = [
  { id: ME, name: 'Robin', duke: 'cornelius_the_dreamer', inputs: { gold: 5, magic: 3, fight: 4, vp: 17, domainCount: 6, domainPoints: 21, monsterPoints: 14 } },
  { id: id(2), name: 'Sam', duke: 'isabella_the_righteous', inputs: { gold: 2, magic: 6, fight: 1, vp: 12, helmet: 5, holy: 7, domainPoints: 13, monsterPoints: 18 } },
  { id: id(3), name: 'Alex', duke: 'karsten_the_wolf', inputs: { gold: 7, magic: 2, fight: 3, vp: 15, hammer: 6, citizenCount: 19, domainPoints: 8, monsterPoints: 11 } },
  { id: id(4), name: 'Jo', duke: 'mico_the_monster_slayer', inputs: { gold: 1, magic: 1, fight: 6, vp: 9, monstersCount: 11, bossCount: 2, domainPoints: 5, monsterPoints: 27 } },
].map((player) => ({
  ...player,
  total: calculateTotalScore(cards.find((card) => card.slug === player.duke), player.inputs),
}))

const ranked = [...PLAYERS].sort((a, b) => b.total - a.total)

const profile = (player) => ({
  id: player.id,
  display_name: player.name,
  public_player_id: `${player.name.toUpperCase()}-24`,
  created_at: NOW,
  updated_at: NOW,
})

const seat = (session, locked) => (player, index) => ({
  id: id(1000 + index + (locked ? 100 : 0)),
  session_id: session.id,
  owner_user_id: player.id,
  scored_by_user_id: player.id,
  guest_profile_id: null,
  guest_entry_id: null,
  player_name: null,
  recap_player_name: player.name,
  recap_player_id: `${player.name.toUpperCase()}-24`,
  duke_slug: player.duke,
  inputs: player.inputs,
  score_total: player.total,
  draft_duke_slug: null,
  draft_inputs: null,
  draft_score_total: null,
  draft_updated_at: null,
  confirmed_revision: 1,
  game_locked: locked,
  included_in_stats: locked,
  final_rank: ranked.indexOf(player) + 1,
  placement: ranked.indexOf(player) + 1,
  is_winner: ranked[0] === player,
  player_count: PLAYERS.length,
  created_at: NOW,
  updated_at: NOW,
})

const session = (entry, status) => ({
  id: entry.id,
  join_code: entry.code,
  session_name: null,
  status,
  created_by: ME,
  created_at: NOW,
  expected_player_count: PLAYERS.length,
  score_revision: 1,
  notified_at: null,
})

const TABLES = {
  profiles: PLAYERS.map(profile),
  game_sessions: [session(OPEN, 'active'), session(DONE, 'completed')],
  session_players: [OPEN, DONE].flatMap((entry) =>
    PLAYERS.map((player, index) => ({
      id: id(500 + index + (entry === DONE ? 50 : 0)),
      session_id: entry.id,
      user_id: player.id,
      joined_at: NOW,
    }))
  ),
  session_scores: [
    ...PLAYERS.map(seat(OPEN, false)),
    ...PLAYERS.map(seat(DONE, true)),
  ],
}

/** Robin's seat while still typing: a draft, with no saved score yet. */
const draftOf = (row) => ({
  ...row,
  duke_slug: null,
  score_total: null,
  inputs: null,
  draft_duke_slug: row.duke_slug,
  draft_inputs: row.inputs,
  draft_score_total: row.score_total,
  draft_updated_at: NOW,
})
let isTyping = false

/** Enough of PostgREST's filter syntax for the queries the app makes. */
function query(table, params) {
  let rows = TABLES[table] ?? []
  if (table === 'session_scores' && isTyping) {
    rows = rows.map((row) => (row.session_id === OPEN.id && row.owner_user_id === ME ? draftOf(row) : row))
  }

  for (const [column, expression] of params) {
    const [operator] = expression.split('.', 1)
    const value = expression.slice(operator.length + 1)
    if (operator === 'eq') rows = rows.filter((row) => String(row[column]) === value)
    if (operator === 'neq') rows = rows.filter((row) => String(row[column]) !== value)
    if (operator === 'is') rows = rows.filter((row) => String(row[column] ?? null) === value)
    if (operator === 'in') {
      const allowed = value.slice(1, -1).split(',').map((item) => item.replaceAll('"', ''))
      rows = rows.filter((row) => allowed.includes(String(row[column])))
    }
  }

  const limit = Number(params.get('limit'))
  return limit > 0 ? rows.slice(0, limit) : rows
}

const user = {
  id: ME,
  aud: 'authenticated',
  role: 'authenticated',
  email: 'robin@example.com',
  app_metadata: { provider: 'email' },
  user_metadata: { display_name: 'Robin' },
  created_at: NOW,
}

const base64url = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')
const expiresAt = Math.floor(Date.now() / 1000) + 86_400
const authSession = {
  access_token: `${base64url({ alg: 'HS256', typ: 'JWT' })}.${base64url({ sub: ME, role: 'authenticated', aud: 'authenticated', exp: expiresAt })}.c2ln`,
  refresh_token: 'screenshots',
  token_type: 'bearer',
  expires_in: 86_400,
  expires_at: expiresAt,
  user,
}

async function answerSupabase(route) {
  const request = route.request()
  const url = new URL(request.url())
  const headers = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': '*',
    'access-control-allow-methods': '*',
    'access-control-expose-headers': '*',
  }
  const json = (body, status = 200, extra = {}) =>
    route.fulfill({
      status,
      headers: { ...headers, 'content-type': 'application/json', ...extra },
      body: JSON.stringify(body),
    })

  if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
  if (url.pathname.startsWith('/auth/v1/user')) return json(user)
  if (url.pathname.startsWith('/auth/v1/')) return json(authSession)

  const [, table] = url.pathname.match(/^\/rest\/v1\/([a-z_]+)$/) ?? []
  if (!table) return json(null)

  const rows = query(table, url.searchParams)
  const one = request.headers().accept?.includes('vnd.pgrst.object')
  const range = { 'content-range': `0-${Math.max(rows.length - 1, 0)}/${rows.length}` }

  if (request.method() === 'HEAD') return route.fulfill({ status: 200, headers: { ...headers, ...range } })
  if (one && rows.length === 0) return json({ code: 'PGRST116', message: 'No rows' }, 406)
  return json(one ? rows[0] : rows, 200, range)
}

// ------------------------------------------------------------------- screens

const at = (pathname, entry) => `${pathname}?sessionId=${entry.id}&joinCode=${entry.code}`

/** `ready` is text that is only on screen once the data has arrived. */
const SCREENS = [
  { name: '1-score', url: at('/score', OPEN), typing: true, ready: /Cornelius/ },
  { name: '2-victory', url: at('/victory', DONE), ready: new RegExp(ranked[0].name) },
  { name: '3-choose-duke', url: at('/duke-select', OPEN), ready: /Duke/ },
  { name: '4-compare', url: at('/compare', OPEN), ready: /Sam/ },
  { name: '5-game-hub', url: '/create-session', ready: new RegExp(OPEN.code) },
]

// -------------------------------------------------------------------- server

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ttf': 'font/ttf', '.ico': 'image/x-icon',
}

function serve(directory) {
  const server = http.createServer((request, response) => {
    const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname)
    const file = [pathname, `${pathname}.html`, path.join(pathname, 'index.html')]
      .map((candidate) => path.join(directory, candidate))
      .find((candidate) => candidate.startsWith(directory) && fs.existsSync(candidate) && fs.statSync(candidate).isFile())

    if (!file) {
      response.writeHead(404)
      return response.end()
    }
    response.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' })
    fs.createReadStream(file).pipe(response)
  })
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)))
}

function buildWeb() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'store-web-'))
  const cacheDirectory = path.join(os.tmpdir(), 'store-web-cache')
  fs.mkdirSync(cacheDirectory, { recursive: true })
  console.log('Exporting the web build (about a minute)...')
  const result = spawnSync('npx', ['expo', 'export', '--platform', 'web', '--output-dir', directory], {
    cwd: root,
    encoding: 'utf8',
    shell: process.platform === 'win32',
    env: {
      ...process.env,
      // Metro's cache keeps EXPO_PUBLIC_ values from earlier builds and lives
      // in the temporary folder, so this build gets a folder of its own.
      TMPDIR: cacheDirectory,
      TEMP: cacheDirectory,
      EXPO_PUBLIC_SUPABASE_URL: SUPABASE,
      EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'screenshots',
      EXPO_PUBLIC_SENTRY_DSN: '',
      EXPO_PUBLIC_PHOTO_SCORING: process.env.EXPO_PUBLIC_PHOTO_SCORING ?? 'off',
      EXPO_PUBLIC_CARD_ART: artFree ? 'off' : 'on',
    },
  })
  if (result.status !== 0) throw new Error(`expo export failed:\n${result.stdout}\n${result.stderr}`)
  return directory
}

// ----------------------------------------------------------- feature graphic

const appName = artFree ? 'Duke Scoring' : 'Valeria Score'
const featureGraphic = `<!doctype html><meta charset="utf-8"><style>
  * { box-sizing: border-box; margin: 0; }
  body { width: 1024px; height: 500px; background: linear-gradient(120deg, #2B1B66, #0A0F1E 70%); color: #F8F7FF;
    display: flex; align-items: center; justify-content: space-between; padding: 0 76px;
    font-family: 'Liberation Sans', Helvetica, Arial, sans-serif; }
  h1 { font: 700 82px/1.05 'Liberation Serif', Georgia, serif; }
  p { font-size: 32px; line-height: 1.35; color: #CFC7E8; margin-top: 18px; }
  small { display: block; font-size: 20px; color: #A79ECB; margin-top: 28px; }
  ol { list-style: none; padding: 0; width: 330px; display: grid; gap: 12px; }
  li { display: flex; justify-content: space-between; font-size: 30px; font-weight: 700; padding: 15px 24px;
    border-radius: 16px; background: rgba(142, 114, 255, 0.18); border: 2px solid rgba(170, 145, 255, 0.35); }
  li:first-child { background: #7B5CFF; border-color: #B7A5FF; }
</style><div><h1>${appName}</h1><p>Every player scores<br>on their own phone.</p>
<small>Unofficial fan-made score keeper</small></div>
<ol>${ranked.map((player) => `<li><span>${player.name}</span><span>${player.total}</span></li>`).join('')}</ol>`

// ----------------------------------------------------------------------- run

const { chromium } = loadPlaywright()
const directory = path.resolve(reuse ?? buildWeb())
const server = await serve(directory)
const origin = `http://127.0.0.1:${server.address().port}`
const browser = await chromium.launch()
const failures = []

try {
  for (const device of DEVICES) {
    const outDir = path.join(root, 'store/screenshots', `${device.name}${suffix}`)
    fs.rmSync(outDir, { recursive: true, force: true })
    fs.mkdirSync(outDir, { recursive: true })

    for (const screen of SCREENS) {
      isTyping = Boolean(screen.typing)
      const context = await browser.newContext({
        viewport: { width: device.width, height: device.height },
        deviceScaleFactor: device.scale,
        isMobile: true,
        hasTouch: true,
        colorScheme: 'dark',
        reducedMotion: 'reduce',
      })
      // Whatever address the build was made with, it is answered from memory.
      await context.route((url) => url.origin !== origin, answerSupabase)
      await context.routeWebSocket(/.*/, () => {})
      await context.addInitScript((value) => {
        const ref = value.host.split('.')[0]
        localStorage.setItem(`sb-${ref}-auth-token`, JSON.stringify(value.session))
      }, { host: new URL(SUPABASE).hostname, session: authSession })

      const page = await context.newPage()
      page.on('pageerror', (error) => failures.push(`${device.name}/${screen.name}: ${error.message}`))
      await page.goto(origin + screen.url)
      try {
        await page.getByText(screen.ready).first().waitFor({ timeout: 20_000 })
      } catch {
        failures.push(`${device.name}/${screen.name}: "${screen.ready}" never appeared (at ${page.url()})`)
      }
      await page.waitForLoadState('networkidle')
      await page.waitForTimeout(1500)
      await page.screenshot({ path: path.join(outDir, `${screen.name}.png`) })
      await context.close()
    }
    console.log(`Wrote ${path.relative(root, outDir)}`)
  }

  const page = await browser.newPage({ viewport: { width: 1024, height: 500 } })
  await page.setContent(featureGraphic)
  await page.screenshot({ path: path.join(root, 'store/screenshots', `feature-graphic${suffix}.png`) })
  console.log(`Wrote store/screenshots/feature-graphic${suffix}.png`)
} finally {
  await browser.close()
  server.close()
}

if (failures.length) {
  console.error(`\nLook at these before using the pictures:\n${failures.map((line) => `  - ${line}`).join('\n')}`)
  process.exitCode = 1
}

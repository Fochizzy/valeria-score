#!/usr/bin/env node
/**
 * Draws the original, typographic stand-ins used when EXPO_PUBLIC_CARD_ART=off
 * (see metro.config.js). Nothing here copies the publisher's art: every tile is
 * type, flat shapes, and Material Community Icons (Apache 2.0).
 *
 *   npm run build:artfree
 *
 * Each output mirrors the path of the asset it replaces, so
 * assets/cards/x.webp is replaced by assets/artfree/cards/x.webp.
 * Run it again whenever data/cards.ts or the list of assets changes;
 * scripts/check-release.mjs fails if a tile no longer matches its rule.
 */
import { Buffer } from 'node:buffer'
import fs from 'node:fs'
import path from 'node:path'
import { cards } from '../../data/cards.ts'
import { loadPlaywright } from './playwright.mjs'
import { describeRule } from './rule-lines.mjs'

const root = path.resolve(import.meta.dirname, '../..')
const outDir = path.join(root, 'assets/artfree')
const iconDir = path.join(root, 'node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons')
const glyphs = JSON.parse(
  fs.readFileSync(path.join(iconDir, 'glyphmaps/MaterialCommunityIcons.json'), 'utf8')
)
const iconFont = fs.readFileSync(path.join(iconDir, 'Fonts/MaterialCommunityIcons.ttf')).toString('base64')

const SERIF = `'Liberation Serif', Georgia, 'Times New Roman', serif`
const SANS = `'Liberation Sans', Helvetica, Arial, sans-serif`

const glyph = (name) => {
  if (!glyphs[name]) throw new Error(`No Material Community icon called ${name}`)
  return `<span class="mci">&#x${glyphs[name].toString(16)};</span>`
}

const escapeHtml = (text) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

const page = (body, css = '') => `<!doctype html><meta charset="utf-8"><style>
@font-face { font-family: mci; src: url(data:font/ttf;base64,${iconFont}); }
* { box-sizing: border-box; margin: 0; }
html, body { width: 100%; height: 100%; background: transparent; overflow: hidden; }
.mci { font-family: mci; font-weight: 400; line-height: 1; }
${css}</style>${body}`

function dukeTile(card, index) {
  // Golden-angle hues keep neighbors in the alphabetical list easy to tell apart.
  const hue = Math.round((262 + index * 137.5) % 360)
  const lines = describeRule(card)
  const [title, ...rest] = card.name.split(/ (?=the |of |lord |master |saint )/i)
  const first = title.replace(/,$/, '')

  return page(
    `<main><div class="mono">${escapeHtml(card.name.replace(/^(Sir|High Priestess) /, '')[0])}</div>
     <h1>${escapeHtml(first)}</h1><h2>${escapeHtml(rest.join(' ')) || '&nbsp;'}</h2>
     <ul>${lines.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul></main>`,
    `main { width: 100%; height: 100%; padding: 26px 24px; text-align: center; color: #fff;
       background: linear-gradient(160deg, hsl(${hue} 46% 30%), hsl(${hue} 55% 13%));
       border: 10px solid hsl(${hue} 45% 44%); display: flex; flex-direction: column; align-items: center; }
     .mono { font: 700 172px/150px ${SERIF}; color: hsl(${hue} 75% 82%); flex: 1; display: flex; align-items: center; }
     h1 { font: 700 ${first.length > 18 ? 46 : 56}px/1.05 ${SERIF}; white-space: nowrap; }
     h2 { font: italic 400 34px/1.2 ${SERIF}; color: hsl(${hue} 60% 86%); margin-bottom: 14px; }
     ul { list-style: none; padding: 0; font: 700 ${lines.length > 4 ? 29 : 36}px/1.24 ${SANS}; }`
  )
}

const ICONS = {
  'icons.gold': ['circle-multiple', '#F4C85C', '#2A2008'],
  'icons.mana': ['water', '#64A8FF', '#08182E'],
  'icons.fight': ['sword-cross', '#FF7A7A', '#2E0A0A'],
  'icons.hammer': ['hammer', '#F2AE72', '#2E1806'],
  'icons.helmet': ['shield', '#8AD3FF', '#08202E'],
  'icons.key': ['key-variant', '#C7A6FF', '#1C0F33'],
  'icons.holy': ['white-balance-sunny', '#F3E7A1', '#2B2608'],
  'icons.citizen': ['account', '#7BD88F', '#0A2A12'],
  'icons.monsters': ['paw', '#FF8C8C', '#2E0C0C', '#'],
  'icons.monsters_points': ['paw', '#FFA26E', '#2E1406', 'PTS'],
  'icons.domain': ['castle', '#6CD4C5', '#062A25', '#'],
  'icons.domain_points': ['castle', '#72C4FF', '#06202E', 'PTS'],
  'icons.boss': ['skull', '#FF6B6B', '#2E0606'],
  'icons.second': ['chevron-triple-up', '#C084FC', '#1E0A33'],
  'icons.claw': ['paw', '#F59E0B', '#2B1A02'],
  'icons.minion': ['emoticon-devil', '#94A3B8', '#0F1620'],
  'icons.vp1': ['star-circle', '#FFB4E1', '#330A24'],
  'icons.vp2': ['star-circle', '#FFB4E1', '#330A24'],
}

function scoreIcon([name, background, ink, tag]) {
  return page(
    `<main>${glyph(name)}${tag ? `<b>${tag}</b>` : ''}</main>`,
    `main { width: 100%; height: 100%; border-radius: 36px; background: ${background}; color: ${ink};
       display: flex; flex-direction: column; align-items: center; justify-content: center; font-size: ${tag ? 88 : 116}px; }
     b { font: 900 38px/36px ${SANS}; }`
  )
}

const wordmark = (title, subtitle) =>
  page(
    `<main><h1>${title}</h1>${subtitle ? `<h2>${subtitle}</h2>` : ''}</main>`,
    `main { width: 100%; height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; }
     h1 { font: 700 ${subtitle ? 285 : 300}px/1 ${SERIF}; letter-spacing: 18px; margin-right: -18px; color: #E4DAFF;
       -webkit-text-stroke: 4px #5A3FD4; paint-order: stroke fill; }
     h2 { font: 700 76px/1.3 ${SANS}; letter-spacing: 14px; margin-right: -14px; color: #B7A5FF; }`
  )

/** Backdrops keep the light or dark tone the screens' overlays were tuned for. */
const backdrop = (from, to, ink) =>
  page(
    `<main></main>`,
    `main { width: 100%; height: 100%; background:
       repeating-linear-gradient(45deg, ${ink} 0 2px, transparent 2px 70px),
       repeating-linear-gradient(-45deg, ${ink} 0 2px, transparent 2px 70px),
       radial-gradient(circle at 50% 35%, ${from}, ${to}); }`
  )

const appIcon = page(
  `<main>${glyph('crown')}</main>`,
  `main { width: 100%; height: 100%; background: linear-gradient(160deg, #6B4DF0, #1B1040); color: #F8F7FF;
     display: flex; align-items: center; justify-content: center; font-size: 560px; }`
)

const jobs = [
  ...cards.map((card, index) => [`cards/${card.slug}.webp`, 640, 640, dukeTile(card, index)]),
  ...Object.entries(ICONS).map(([name, spec]) => [`icons/${name}.png`, 160, 160, scoreIcon(spec)]),
  ['valeria_logo.png', 1000, 524, wordmark('DUKE', 'SCORING')],
  ['Valeria_Only.png', 1000, 667, wordmark('DUKE', 'SCORING')],
  ['valeria_wordmark.png', 1000, 333, wordmark('DUKE')],
  ['Citizen Backdrop.webp', 640, 1387, backdrop('#F4ECDD', '#C9B99B', 'rgba(120,90,40,0.07)')],
  ['Deletion Page.webp', 640, 1387, backdrop('#A79CB4', '#3B3048', 'rgba(255,255,255,0.05)')],
  ['Player Stats.webp', 640, 1387, backdrop('#5B2FA8', '#12082E', 'rgba(255,255,255,0.04)')],
  ['Purple Player.webp', 640, 1387, backdrop('#33204F', '#120A20', 'rgba(255,255,255,0.04)')],
  ['compare.webp', 640, 1387, backdrop('#101B3D', '#050914', 'rgba(255,255,255,0.03)')],
  ['icon.png', 1024, 1024, appIcon],
]

const { chromium } = loadPlaywright()
const browser = await chromium.launch()
fs.rmSync(outDir, { recursive: true, force: true })

for (const [name, width, height, html] of jobs) {
  const file = path.join(outDir, name)
  fs.mkdirSync(path.dirname(file), { recursive: true })

  const tab = await browser.newPage({ viewport: { width, height } })
  await tab.setContent(html)
  await tab.evaluate(() => document.fonts.ready)
  const png = await tab.screenshot({ omitBackground: !name.endsWith('.webp') && name !== 'icon.png' })

  if (name.endsWith('.webp')) {
    // Chromium's canvas is the WebP encoder, so no image library is needed.
    const base64 = await tab.evaluate(async (source) => {
      const image = new Image()
      image.src = `data:image/png;base64,${source}`
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      canvas.getContext('2d').drawImage(image, 0, 0)
      return canvas.toDataURL('image/webp', 0.9).split(',')[1]
    }, png.toString('base64'))
    fs.writeFileSync(file, Buffer.from(base64, 'base64'))
  } else {
    fs.writeFileSync(file, png)
  }

  await tab.close()
}

await browser.close()

fs.writeFileSync(
  path.join(outDir, 'rules.json'),
  `${JSON.stringify(Object.fromEntries(cards.map((card) => [card.slug, [card.name, ...describeRule(card)]])), null, 2)}\n`
)
console.log(`Drew ${jobs.length} art-free assets in assets/artfree/`)

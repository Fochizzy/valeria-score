#!/usr/bin/env node
/**
 * Checks everything about a store release that can be checked on this machine,
 * without contacting Expo, Apple, or Google.
 *
 *   npm run check:release                 # the build with the publisher's art
 *   npm run check:release -- --art-free   # the EXPO_PUBLIC_CARD_ART=off build
 *   npm run check:release -- --export     # also export a build and list its images
 *
 * Exits 1 on a problem. "To do" lines are steps only the maker can take; they
 * do not fail the check unless --strict is given.
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { cards } from '../data/cards.ts'
import { describeRule } from './store/rule-lines.mjs'

const root = path.resolve(import.meta.dirname, '..')
const artFree = process.argv.includes('--art-free')
const problems = []
const todo = []

const read = (file) => fs.readFileSync(path.join(root, file), 'utf8')
const exists = (file) => fs.existsSync(path.join(root, file))
const check = (condition, message) => condition || problems.push(message)

function pngInfo(file) {
  const bytes = fs.readFileSync(path.join(root, file))
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20), alpha: [4, 6].includes(bytes[25]) }
}

function walk(folder) {
  return fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? walk(path.join(folder, entry.name)) : [path.join(folder, entry.name)]
  )
}

// ---- App configuration
process.env.EXPO_PUBLIC_CARD_ART = artFree ? 'off' : 'on'
const expo = createRequire(import.meta.url)('../app.config.js')({ config: JSON.parse(read('app.json')).expo })
check(expo.runtimeVersion?.policy === 'appVersion', 'app.json: runtimeVersion must follow the app version, or an update can reach a binary without its native modules.')
check(expo.android.package === 'com.fochizzy87.valeriascore', 'app.json: the Android package is not the one already on Google Play.')
check(expo.ios.bundleIdentifier === 'com.fochizzy.valeriascore', 'app.json: the iOS bundle identifier changed.')

const buildProperties = expo.plugins.find((plugin) => plugin[0] === 'expo-build-properties')?.[1]
check(buildProperties?.android?.targetSdkVersion >= 36, 'app.json: Google Play requires target API 36 or higher.')

const usedIcons = [expo.icon, expo.ios.icon, expo.android.icon, expo.android.adaptiveIcon.foregroundImage, expo.splash.image, expo.web.favicon]
check(usedIcons.every((file) => file.includes('artfree') === artFree), `The app's icons do not match this build: ${usedIcons.join(', ')}`)
check(/Valeria/.test(JSON.stringify([expo.name, expo.plugins])) !== artFree, "The app's name or permission texts do not match this build.")

const iosIcon = expo.ios.icon
const icon = pngInfo(iosIcon)
check(icon.width === 1024 && icon.height === 1024 && !icon.alpha, `${iosIcon}: Apple needs 1024 x 1024 without transparency.`)

// ---- Listings
const filled = exists('store/filled/apple')
const listings = filled ? 'store/filled' : 'store'
const appleFile = `${listings}/apple/store.config${artFree ? '.artfree' : ''}.json`
const apple = JSON.parse(read(appleFile)).apple
const info = apple.info['en-US']
const LIMITS = [
  ['App Store name', info.title, 30],
  ['App Store subtitle', info.subtitle, 30],
  ['App Store promotional text', info.promoText, 170],
  ['App Store description', info.description, 4000],
  ['App Store keywords', info.keywords.join(','), 100],
  ['App Store release notes', info.releaseNotes, 4000],
  ['App Review notes', apple.review.notes, 4000],
]
const google = `${listings}/google${artFree ? '-artfree' : ''}`
for (const [file, limit] of [['title', 30], ['short-description', 80], ['full-description', 4000], ['release-notes', 500]]) {
  LIMITS.push([`Play ${file}`, read(`${google}/${file}.txt`).trim(), limit])
}
for (const [label, text, limit] of LIMITS) {
  check(text.length <= limit, `${label} is ${text.length} characters; the limit is ${limit}.`)
  console.log(`${String(text.length).padStart(5)} / ${String(limit).padEnd(5)} ${label}`)
}
check(info.title === expo.name, `App Store name "${info.title}" differs from the app's name "${expo.name}".`)
check(apple.version === expo.version, `${appleFile} is for version ${apple.version}, app.json says ${expo.version}.`)

// ---- Pictures
for (const [folder, width, height] of [['iphone-6.9', 1320, 2868], ['android-phone', 1080, 1920]]) {
  const directory = `store/screenshots/${folder}${artFree ? '-artfree' : ''}`
  if (!exists(directory)) {
    todo.push(`Make the screenshots: npm run store:screenshots${artFree ? ' -- --art-free' : ''}`)
    continue
  }
  for (const name of fs.readdirSync(path.join(root, directory))) {
    const picture = pngInfo(`${directory}/${name}`)
    check(picture.width === width && picture.height === height && !picture.alpha, `${directory}/${name} must be ${width} x ${height} without transparency.`)
  }
}

// ---- Art-free stand-ins
const drawn = JSON.parse(read('assets/artfree/rules.json'))
const stale = cards.filter((card) => JSON.stringify(drawn[card.slug]) !== JSON.stringify([card.name, ...describeRule(card)]))
check(stale.length === 0, `Art-free tiles show an old name or rule for ${stale.map((card) => card.name).join(', ')}. Run: npm run build:artfree`)

// ---- Rules that need the app itself
const appSource = ['app', 'components', 'lib']
  .flatMap((folder) => walk(path.join(root, folder)))
  .filter((file) => /\.tsx?$/.test(file))
  .map((file) => fs.readFileSync(file, 'utf8'))
  .join('\n')
check(/Anthropic/.test(appSource), 'The app never names Anthropic. Apple guideline 5.1.2(i) needs it named, with permission asked, before the first photo is sent.')
check(/Delete My Account/.test(appSource), 'Account deletion is not in the app. Both stores require it.')

// ---- What only the maker can fill in
for (const file of ['public/privacy.html', 'public/support.html', appleFile]) {
  const open = [...new Set(read(file).match(/\{\{[A-Z_]+\}\}/g) ?? [])]
  if (open.length) todo.push(`${file} still has ${open.join(', ')}. See docs/store-launch.md, step 1.`)
}
if (/APPLE_TEAM_ID/.test(exists('public/.well-known/apple-app-site-association') ? read('public/.well-known/apple-app-site-association') : '')) {
  todo.push('public/.well-known/apple-app-site-association needs the Apple team ID.')
}
if (!exists('public/review-sample.jpg')) {
  todo.push('Add public/review-sample.jpg: your own photo of finished cards on a table, for App Review.')
}
if (!artFree) todo.push("Have the publisher's written permission before submitting this build, or use --art-free.")

// ---- The images that really end up in a build
if (process.argv.includes('--export')) {
  const output = fs.mkdtempSync(path.join(os.tmpdir(), 'release-export-'))
  console.log('\nExporting the iOS and Android bundles...')
  const result = spawnSync('npx', ['expo', 'export', '--platform', 'ios', '--platform', 'android', '--output-dir', output], {
    cwd: root,
    encoding: 'utf8',
    shell: process.platform === 'win32',
    env: {
      EXPO_PUBLIC_SUPABASE_URL: 'https://check.invalid',
      EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'check',
      ...process.env,
      // A separate Metro cache, so these values never leak into a real build.
      TMPDIR: output,
      EXPO_PUBLIC_CARD_ART: artFree ? 'off' : 'on',
    },
  })
  if (result.status !== 0) {
    problems.push(`expo export failed:\n${result.stdout}\n${result.stderr}`)
  } else {
    // Exported names are content hashes, so compare bytes with the source art.
    const digest = (file) => fs.readFileSync(file).toString('base64')
    const shipped = new Set(walk(path.join(output, 'assets')).map(digest))
    const ours = walk(path.join(root, 'assets')).filter((file) => /\.(png|webp|jpg)$/.test(file))
    const inBuild = ours.filter((file) => shipped.has(digest(file))).map((file) => path.relative(root, file))
    const original = inBuild.filter((file) => /^assets[\\/](artfree|nav)[\\/]/.test(file))
    console.log(`${inBuild.length} of our images are in the bundles, ${inBuild.length - original.length} with game art.`)
    if (artFree) {
      const leaked = inBuild.filter((file) => !original.includes(file))
      check(leaked.length === 0, `Art-free build contains ${leaked.join(', ')}`)
      check(original.length > 40, 'The art-free build is missing its stand-ins.')
    } else {
      const wrong = inBuild.filter((file) => /artfree/.test(file))
      check(wrong.length === 0, `Normal build contains art-free images: ${wrong.join(', ')}`)
    }
  }
  fs.rmSync(output, { recursive: true, force: true })
}

if (todo.length) console.log(`\nTo do before submitting:\n${[...new Set(todo)].map((line) => `  - ${line}`).join('\n')}`)
if (problems.length) console.error(`\nProblems:\n${problems.map((line) => `  - ${line}`).join('\n')}`)
else console.log('\nNo problems found.')
process.exitCode = problems.length || (process.argv.includes('--strict') && todo.length) ? 1 : 0

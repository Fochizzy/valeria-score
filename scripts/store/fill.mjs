#!/usr/bin/env node
/**
 * Puts your details into the store texts.
 *
 *   cp store/details.example.json store/filled/details.json   # then edit it
 *   npm run store:fill
 *
 * Reads store/filled/details.json and writes finished copies to store/filled/,
 * which git ignores because it holds your phone number and the demo password.
 * The two web pages go from store/web/ to public/. They only take the web
 * address, your name, and the support address. Edit them in store/web/.
 */
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '../..')
const detailsPath = path.join(root, 'store/filled/details.json')

if (!fs.existsSync(detailsPath)) {
  console.error('Missing store/filled/details.json. Copy store/details.example.json there and edit it.')
  process.exit(1)
}

const details = JSON.parse(fs.readFileSync(detailsPath, 'utf8'))
const example = JSON.parse(fs.readFileSync(path.join(root, 'store/details.example.json'), 'utf8'))
const missing = Object.keys(example).filter((key) => !details[key]?.trim() || details[key] === example[key])

if (missing.length) {
  console.error(`Still to fill in store/filled/details.json: ${missing.join(', ')}`)
  process.exit(1)
}

const escapers = {
  '.json': (value) => JSON.stringify(value).slice(1, -1),
  '.html': (value) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;'),
}

function fill(source, target) {
  const escape = escapers[path.extname(source)] ?? ((value) => value)
  const text = fs
    .readFileSync(source, 'utf8')
    .replace(/\{\{([A-Z_]+)\}\}/g, (placeholder, key) => (details[key] ? escape(details[key].trim()) : placeholder))
  fs.mkdirSync(path.dirname(target), { recursive: true })
  fs.writeFileSync(target, text)
  console.log(path.relative(root, target))
}

for (const folder of ['apple', 'google', 'google-artfree']) {
  for (const name of fs.readdirSync(path.join(root, 'store', folder))) {
    fill(path.join(root, 'store', folder, name), path.join(root, 'store/filled', folder, name))
  }
}
for (const name of ['publisher-permission-letter.md', 'privacy-answers.md']) {
  fill(path.join(root, 'store', name), path.join(root, 'store/filled', name))
}
for (const name of ['privacy.html', 'support.html']) {
  fill(path.join(root, 'store/web', name), path.join(root, 'public', name))
}

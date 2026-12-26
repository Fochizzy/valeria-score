const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { test } = require('node:test')
const { prepareStatic } = require('../web/prepare-static')

const HASH = 'a'.repeat(32)

test('files with brackets or spaces in their name get one EAS Hosting can serve', (t) => {
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'web-export-'))
  t.after(() => fs.rmSync(dist, { recursive: true, force: true }))

  const write = (name, text) => {
    fs.mkdirSync(path.dirname(path.join(dist, name)), { recursive: true })
    fs.writeFileSync(path.join(dist, name), text)
  }
  const web = 'client/_expo/static/js/web'
  write('server/_expo/routes.json', '{}')
  write('server/join/[code].html', `<script src="/_expo/static/js/web/entry-${HASH}.js"></script>`)
  write(`${web}/entry-${HASH}.js`, `"https://play.example.com";load("/_expo/static/js/web/[code]-${HASH}.js")`)
  write(`client/assets/Citizen Backdrop.${HASH}.webp`, 'picture')
  write(`${web}/[code]-${HASH}.js`, `uri:"/assets/Citizen Backdrop.${HASH}.webp"`)
  write(`${web}/other-${HASH}.js`, 'other()')

  prepareStatic(dist, 'https://play.example.com')

  const scripts = fs.readdirSync(path.join(dist, web))
  const page = scripts.find((name) => name.startsWith('code-'))
  assert.notEqual(page, `code-${HASH}.js`)
  assert.equal(fs.readFileSync(path.join(dist, web, page), 'utf8'), `uri:"/assets/Citizen-Backdrop.${HASH}.webp"`)
  assert.deepEqual(fs.readdirSync(path.join(dist, 'client/assets')), [`Citizen-Backdrop.${HASH}.webp`])
  assert.ok(scripts.includes(`other-${HASH}.js`))

  // The entry changed, so it needs a name no browser has cached.
  const entry = scripts.find((name) => name.startsWith('entry-'))
  assert.notEqual(entry, `entry-${HASH}.js`)
  assert.match(fs.readFileSync(path.join(dist, web, entry), 'utf8'), new RegExp(`/${page}`))

  // The page itself keeps its name: the server finds it by route.
  assert.match(fs.readFileSync(path.join(dist, 'server/join/[code].html'), 'utf8'), new RegExp(entry))
})

import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'

const dukeSelectSource = fs.readFileSync(
  path.join(process.cwd(), 'app', 'duke-select.tsx'),
  'utf8'
)
const dukeLogoBannerSource = fs.readFileSync(
  path.join(process.cwd(), 'components', 'DukeLogoBanner.tsx'),
  'utf8'
)

test('duke select hero shows the full Valeria logo without clipping it', () => {
  assert.match(dukeSelectSource, /<DukeLogoBanner style=\{styles\.logoBanner\} \/>/)
  assert.match(
    dukeLogoBannerSource,
    /<Image\s+source=\{wordmark\}\s+style=\{styles\.wordmark\}\s+resizeMode="contain"/
  )
})

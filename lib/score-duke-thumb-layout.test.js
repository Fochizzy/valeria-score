import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { cards } from '../data/cards.ts'
import { readImageInfo } from '../supabase/functions/_shared/tableau/image.ts'

const root = process.cwd()

test('every duke card uses the same square HD canvas', () => {
  const widths = new Set()
  for (const { slug } of cards) {
    const image = fs.readFileSync(path.join(root, 'assets', 'cards', slug + '.webp'))
    const info = readImageInfo(image)
    assert.equal(info?.mediaType, 'image/webp', slug)
    assert.equal(info.width, info.height, slug)
    assert.ok(info.width >= 1080, slug)
    widths.add(info.width)
  }
  assert.equal(widths.size, 1)
})

test('score screens fit every full duke card in a square frame', () => {
  const score = fs.readFileSync(path.join(root, 'app', 'score.tsx'), 'utf8')
  const solo = fs.readFileSync(path.join(root, 'app', 'solo-score.tsx'), 'utf8')
  const styles = fs.readFileSync(path.join(root, 'components', 'score-sheet-styles.ts'), 'utf8')

  assert.match(score, /<View style=\{styles\.dukeThumbWrap\}>/)
  assert.match(score, /style=\{styles\.dukeThumb\}\s+resizeMode="contain"/)
  assert.match(styles, /dukeThumbWrap:\s*\{\s*width:\s*(\d+),\s*height:\s*\1,/)

  assert.match(solo, /style=\{styles\.dukePreviewImage\} resizeMode="contain"/)
  assert.match(solo, /dukePreviewCard:\s*\{\s*width:\s*(\d+),\s*height:\s*\1,/)
  assert.doesNotMatch(solo, /dukePreviewCardPortrait|portraitDukeSlugs/)
})

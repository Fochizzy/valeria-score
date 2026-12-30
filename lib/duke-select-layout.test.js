import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'

const dukeSelectSource = fs.readFileSync(
  path.join(process.cwd(), 'app', 'duke-select.tsx'),
  'utf8'
)

test('selected duke preview sizes the square card art to fit, so the full card stays visible', () => {
  assert.match(
    dukeSelectSource,
    /const previewSide = Math\.floor\(Math\.min\(previewFrame\.width, previewFrame\.height\)\)/
  )
  assert.match(
    dukeSelectSource,
    /style=\{\[styles\.selectedImage, \{ width: previewSide, height: previewSide \}\]\}/
  )
  assert.doesNotMatch(dukeSelectSource, /portraitDukeSlugs/)
})

test('selected duke confirmation fits as a single non-scrolling page with a full logo header', () => {
  assert.match(
    dukeSelectSource,
    /if \(selectedCard\) \{[\s\S]*<View style=\{styles\.screen\}>[\s\S]*styles\.selectedContent/s
  )
  assert.match(
    dukeSelectSource,
    /\{heroCard\}\s*<View style=\{styles\.selectedCard\}>/
  )
  assert.match(
    dukeSelectSource,
    /selectedCard:\s*{[\s\S]*flex:\s*1,[\s\S]*minHeight:\s*0,/s
  )
  assert.match(
    dukeSelectSource,
    /selectedImageWrap:\s*{[\s\S]*flex:\s*1,[\s\S]*minHeight:\s*0,/s
  )
})

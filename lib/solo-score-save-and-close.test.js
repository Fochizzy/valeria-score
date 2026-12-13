import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'

const soloScoreSource = fs.readFileSync(
  path.join(process.cwd(), 'app', 'solo-score.tsx'),
  'utf8'
)

test('saving and closing persists the local draft and returns to the source screen', () => {
  assert.match(soloScoreSource, /const destination = soloGameId \? '\/manage-data' : '\/create-session'/)
  assert.match(soloScoreSource, /async function handleSaveAndClose\(\)[\s\S]*?await persistDraft\(\)\s*router\.dismissTo\(destination\)/)
  assert.match(soloScoreSource, /Save and Close/)
})

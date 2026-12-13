import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'

const soloScoreSource = fs.readFileSync(
  path.join(process.cwd(), 'app', 'solo-score.tsx'),
  'utf8'
)

test('saving a new solo result opens statistics and saving an edit returns to history', () => {
  assert.match(soloScoreSource, /await saveSoloGameResult\(\{\s*id: soloGameId,\s*newGameId: soloGameId \? undefined : openedDraft\.id/)
  assert.match(soloScoreSource, /setConfirmedSaved\(true\)[\s\S]*?await removeSoloDraft\(/)
  assert.match(soloScoreSource, /function openSavedDestination\(\)[\s\S]*?router\.dismissTo\('\/manage-data'\)[\s\S]*?router\.replace\('\/solo-stats'\)/)
})

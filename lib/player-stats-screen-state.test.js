import assert from 'node:assert/strict'
import test from 'node:test'

import {
  buildPlayerStatsCutoff,
  resolveNextSelectedPlayerKey,
} from './player-stats-screen-state.ts'

test('buildPlayerStatsCutoff preserves the all-time and 30-day filter behavior', () => {
  assert.equal(buildPlayerStatsCutoff('all', Date.UTC(2026, 3, 22)), null)
  assert.equal(
    buildPlayerStatsCutoff('30d', Date.UTC(2026, 3, 22)),
    '2026-03-23T00:00:00.000Z'
  )
})

test('resolveNextSelectedPlayerKey keeps the current selection when still available', () => {
  assert.equal(
    resolveNextSelectedPlayerKey(
      [{ player_key: 'user:user-1' }, { player_key: 'guest:guest-1' }],
      'guest:guest-1'
    ),
    'guest:guest-1'
  )
})

test('resolveNextSelectedPlayerKey clears missing or empty selections', () => {
  assert.equal(
    resolveNextSelectedPlayerKey(
      [{ player_key: 'user:user-1' }, { player_key: 'guest:guest-1' }],
      'missing'
    ),
    null
  )

  assert.equal(resolveNextSelectedPlayerKey([], 'user:user-1'), null)
  assert.equal(
    resolveNextSelectedPlayerKey([{ player_key: 'user:user-1' }], null),
    null
  )
})

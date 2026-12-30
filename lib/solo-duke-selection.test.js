import assert from 'node:assert/strict'
import test from 'node:test'

import { applySoloDukeSelection, createEmptySoloDraft, validateSoloGameSetup } from './solo-mode.ts'

const playerDuke = 'aguilar_the_gilded_knight'
const darkLordDuke = 'cornelius_the_dreamer'

test('both sides can record a different Duke, and neither can select the other side’s Duke', () => {
  const withPlayer = applySoloDukeSelection(createEmptySoloDraft(), 'player', playerDuke)
  assert.strictEqual(applySoloDukeSelection(withPlayer, 'dark_lord', playerDuke), withPlayer)

  const withBoth = applySoloDukeSelection(withPlayer, 'dark_lord', darkLordDuke)
  assert.equal(withBoth.player.dukeSlug, playerDuke)
  assert.equal(withBoth.darkLord.dukeSlug, darkLordDuke)
  assert.strictEqual(applySoloDukeSelection(withBoth, 'player', darkLordDuke), withBoth)
})

test('a contested game with a previously saved duplicate Duke must be corrected before saving', () => {
  const contested = {
    victoryCondition: 'five_stacks_exhausted',
    playerDukeSlug: playerDuke,
    darkLordDukeSlug: playerDuke,
  }

  assert.deepEqual(validateSoloGameSetup(contested), {
    ok: false,
    reason: 'Choose different Dukes for the Player and Dark Lord.',
  })
  assert.deepEqual(validateSoloGameSetup({ ...contested, darkLordDukeSlug: darkLordDuke }), {
    ok: true,
    reason: '',
  })
})

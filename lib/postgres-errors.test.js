import assert from 'node:assert/strict'
import test from 'node:test'

import { isLikelyNetworkError } from './network-retry.ts'
import {
  GAME_FINISHED_SQLSTATE,
  GameFinishedError,
  isGameFinishedWriteError,
  isUniqueViolation,
} from './postgres-errors.ts'

test('isUniqueViolation matches only SQLSTATE 23505', () => {
  assert.equal(isUniqueViolation({ code: '23505', message: 'duplicate key' }), true)
  assert.equal(isUniqueViolation({ code: '23503', message: 'foreign key' }), false)
  assert.equal(isUniqueViolation(new Error('duplicate key')), false)
  assert.equal(isUniqueViolation(null), false)
})

test('isGameFinishedWriteError recognises the server SQLSTATE, its message and the app error', () => {
  assert.equal(GAME_FINISHED_SQLSTATE, 'VSFIN')
  assert.equal(isGameFinishedWriteError({ code: 'VSFIN', message: '' }), true)
  assert.equal(
    isGameFinishedWriteError({
      code: 'P0001',
      message: 'This game is finished. Ask the host to reopen it before changing scores.',
    }),
    true
  )
  assert.equal(isGameFinishedWriteError(new GameFinishedError()), true)
})

test('isGameFinishedWriteError leaves other failures alone', () => {
  assert.equal(isGameFinishedWriteError({ code: '42501', message: 'permission denied' }), false)
  assert.equal(isGameFinishedWriteError(new Error('Network request failed')), false)
  assert.equal(isGameFinishedWriteError(undefined), false)
})

test('a game-finished error is never treated as a network blip to retry', () => {
  assert.equal(isLikelyNetworkError(new GameFinishedError()), false)
})

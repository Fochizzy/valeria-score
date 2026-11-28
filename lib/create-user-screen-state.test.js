import assert from 'node:assert/strict'
import test from 'node:test'

import {
  getCreateUserValidationError,
  resolveCreateUserRoute,
} from './create-user-screen-state.ts'

test('create-user validation preserves missing-info and short-password messages', () => {
  assert.deepEqual(
    getCreateUserValidationError({
      email: '',
      password: '',
    }),
    {
      title: 'Missing info',
      message: 'Enter an email and password.',
    }
  )

  assert.deepEqual(
    getCreateUserValidationError({
      email: 'izzy@example.com',
      password: '12345',
    }),
    {
      title: 'Password too short',
      message: 'Use at least 6 characters.',
    }
  )

  assert.equal(
    getCreateUserValidationError({
      email: 'izzy@example.com',
      password: '123456',
    }),
    null
  )
})

test('create-user route helper preserves email-confirmation and player-id routing', () => {
  assert.equal(
    resolveCreateUserRoute({
      hasSession: false,
      publicPlayerId: null,
    }),
    '/login'
  )

  assert.equal(
    resolveCreateUserRoute({
      hasSession: true,
      publicPlayerId: null,
    }),
    '/choose-player-id'
  )

  assert.equal(
    resolveCreateUserRoute({
      hasSession: true,
      publicPlayerId: 'IZZY01',
    }),
    '/create-session'
  )
})

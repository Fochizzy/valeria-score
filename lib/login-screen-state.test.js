import assert from 'node:assert/strict'
import test from 'node:test'

import {
  buildHydratedRememberedLoginState,
  buildRememberedLoginPersistence,
  resolvePostLoginPath,
} from './login-screen-state.ts'

test('login state hydration preserves remembered credential fallback behavior', () => {
  assert.deepEqual(
    buildHydratedRememberedLoginState({
      enabledValue: 'true',
      savedEmail: 'izzy@example.com',
      savedPassword: 'secret',
    }),
    {
      rememberMe: true,
      email: 'izzy@example.com',
      password: 'secret',
    }
  )

  assert.deepEqual(
    buildHydratedRememberedLoginState({
      enabledValue: 'false',
      savedEmail: 'izzy@example.com',
      savedPassword: 'secret',
    }),
    {
      rememberMe: false,
      email: '',
      password: '',
    }
  )
})

test('login persistence helper preserves remember-me storage decisions', () => {
  assert.deepEqual(
    buildRememberedLoginPersistence({
      rememberMe: true,
      email: 'izzy@example.com',
      password: 'secret',
    }),
    {
      rememberMe: true,
      enabledValue: 'true',
      email: 'izzy@example.com',
      password: 'secret',
      shouldClearCredentials: false,
    }
  )

  assert.deepEqual(
    buildRememberedLoginPersistence({
      rememberMe: false,
      email: 'izzy@example.com',
      password: 'secret',
    }),
    {
      rememberMe: false,
      enabledValue: 'false',
      email: 'izzy@example.com',
      password: 'secret',
      shouldClearCredentials: true,
    }
  )
})

test('resolvePostLoginPath preserves player-id routing behavior', () => {
  assert.equal(resolvePostLoginPath('IZZY01'), '/create-session')
  assert.equal(resolvePostLoginPath(null), '/choose-player-id')
})

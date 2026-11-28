import assert from 'node:assert/strict'
import test from 'node:test'

import {
  buildAuthSubmissionInput,
  resolveAuthSuccessRoute,
} from './auth-screen-state.ts'

test('auth submission helper preserves trimmed display name and email', () => {
  assert.deepEqual(
    buildAuthSubmissionInput({
      displayName: '  Izzy  ',
      email: '  izzy@example.com  ',
      password: 'secret',
    }),
    {
      displayName: 'Izzy',
      email: 'izzy@example.com',
      password: 'secret',
    }
  )
})

test('auth success route preserves the legacy home redirect', () => {
  assert.equal(resolveAuthSuccessRoute(), '/home')
})

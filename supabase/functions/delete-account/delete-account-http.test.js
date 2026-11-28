import assert from 'node:assert/strict'
import test from 'node:test'

import {
  buildDeleteAccountJsonResponse,
  buildDeleteAccountOptionsResponse,
  getDeleteAccountErrorMessage,
} from './delete-account-http.ts'

test('buildDeleteAccountOptionsResponse preserves the CORS preflight response', () => {
  const response = buildDeleteAccountOptionsResponse()

  assert.equal(response.status, 200)
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), '*')
  assert.equal(
    response.headers.get('Access-Control-Allow-Headers'),
    'authorization, x-client-info, apikey, content-type'
  )
})

test('buildDeleteAccountJsonResponse keeps JSON responses consistent', async () => {
  const response = buildDeleteAccountJsonResponse({ success: true }, 201)

  assert.equal(response.status, 201)
  assert.equal(response.headers.get('Content-Type'), 'application/json')
  assert.deepEqual(await response.json(), { success: true })
})

test('getDeleteAccountErrorMessage handles unknown errors safely', () => {
  assert.equal(getDeleteAccountErrorMessage(new Error('boom')), 'boom')
  assert.equal(getDeleteAccountErrorMessage('boom'), 'Unknown server error')
})

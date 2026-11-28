import assert from 'node:assert/strict'
import test from 'node:test'

import {
  authorizeDeleteAccountRequest,
  readDeleteAccountEnv,
} from './delete-account-request.ts'

test('readDeleteAccountEnv preserves the expected Supabase environment lookups', () => {
  const env = {
    get(name) {
      return {
        SUPABASE_URL: 'https://project.supabase.co',
        SUPABASE_ANON_KEY: 'anon-key',
        SUPABASE_SERVICE_ROLE_KEY: 'service-role-key',
      }[name]
    },
  }

  assert.deepEqual(readDeleteAccountEnv(env), {
    supabaseUrl: 'https://project.supabase.co',
    supabaseAnonKey: 'anon-key',
    supabaseServiceRoleKey: 'service-role-key',
  })
})

test('authorizeDeleteAccountRequest returns the existing missing-header response', async () => {
  const result = await authorizeDeleteAccountRequest(new Request('https://example.com'), {
    supabaseUrl: 'https://project.supabase.co',
    supabaseAnonKey: 'anon-key',
    createClient: () => {
      throw new Error('createClient should not be called without an auth header')
    },
  })

  assert.equal(result.kind, 'error')
  assert.equal(result.response.status, 401)
  assert.deepEqual(await result.response.json(), {
    error: 'Missing Authorization header',
  })
})

test('authorizeDeleteAccountRequest preserves auth-header forwarding and user authorization', async () => {
  const clientCalls = []

  const result = await authorizeDeleteAccountRequest(new Request('https://example.com', {
    headers: {
      Authorization: 'Bearer token-123',
    },
  }), {
    supabaseUrl: 'https://project.supabase.co',
    supabaseAnonKey: 'anon-key',
    createClient: (url, key, options) => {
      clientCalls.push([url, key, options])

      return {
        auth: {
          async getUser() {
            return {
              data: {
                user: {
                  id: 'user-1',
                },
              },
              error: null,
            }
          },
        },
      }
    },
  })

  assert.deepEqual(clientCalls, [[
    'https://project.supabase.co',
    'anon-key',
    {
      global: {
        headers: {
          Authorization: 'Bearer token-123',
        },
      },
    },
  ]])

  assert.deepEqual(result, {
    kind: 'authorized',
    userId: 'user-1',
  })
})

test('authorizeDeleteAccountRequest returns the existing unauthorized response when getUser fails', async () => {
  const result = await authorizeDeleteAccountRequest(new Request('https://example.com', {
    headers: {
      Authorization: 'Bearer token-123',
    },
  }), {
    supabaseUrl: 'https://project.supabase.co',
    supabaseAnonKey: 'anon-key',
    createClient: () => ({
      auth: {
        async getUser() {
          return {
            data: { user: null },
            error: new Error('auth failed'),
          }
        },
      },
    }),
  })

  assert.equal(result.kind, 'error')
  assert.equal(result.response.status, 401)
  assert.deepEqual(await result.response.json(), {
    error: 'Unauthorized',
  })
})

import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import test from 'node:test'

import { DELETE_ACCOUNT_DATA_RPC, deleteAccountAndData } from './delete-account-service.ts'

const functionDir = path.join(process.cwd(), 'supabase', 'functions', 'delete-account')
const migrationsDir = path.join(process.cwd(), 'supabase', 'migrations')

test('deleteAccountAndData removes the database data in one call, then the auth user', async () => {
  const calls = []

  await deleteAccountAndData(' user-1 ', {
    deleteAccountData: async (userId) => {
      calls.push(['deleteAccountData', userId])
    },
    deleteAuthUserById: async (userId) => {
      calls.push(['deleteAuthUserById', userId])
    },
  })

  assert.deepEqual(calls, [
    ['deleteAccountData', 'user-1'],
    ['deleteAuthUserById', 'user-1'],
  ])
})

test('deleteAccountAndData keeps the auth user when the database step fails', async () => {
  const calls = []

  await assert.rejects(
    () =>
      deleteAccountAndData('user-1', {
        deleteAccountData: async () => {
          calls.push('deleteAccountData')
          throw new Error('delete_account_data failed')
        },
        deleteAuthUserById: async () => {
          calls.push('deleteAuthUserById')
        },
      }),
    /delete_account_data failed/
  )

  assert.deepEqual(calls, ['deleteAccountData'])
})

test('deleteAccountAndData refuses a blank user id', async () => {
  await assert.rejects(
    () =>
      deleteAccountAndData('  ', {
        deleteAccountData: async () => undefined,
        deleteAuthUserById: async () => undefined,
      }),
    /Missing user id/
  )
})

test('the edge function calls delete_account_data and makes no table calls of its own', () => {
  const source = fs.readFileSync(path.join(functionDir, 'index.ts'), 'utf8')

  assert.equal(DELETE_ACCOUNT_DATA_RPC, 'delete_account_data')
  assert.match(source, /admin\.rpc\(DELETE_ACCOUNT_DATA_RPC, \{ p_user_id: safeUserId \}\)/)
  assert.match(source, /admin\.auth\.admin\.deleteUser\(safeUserId\)/)
  assert.doesNotMatch(source, /admin\s*\.from\(/)
})

test('a migration defines delete_account_data for the service role only', () => {
  const defining = fs
    .readdirSync(migrationsDir)
    .filter((name) => name.endsWith('.sql'))
    .sort()
    .filter((name) =>
      /create or replace function public\.delete_account_data\(p_user_id uuid\)/i.test(
        fs.readFileSync(path.join(migrationsDir, name), 'utf8')
      )
    )

  assert.ok(defining.length > 0, 'Expected a migration that defines public.delete_account_data')
  const sql = fs.readFileSync(path.join(migrationsDir, defining.at(-1)), 'utf8')

  assert.match(
    sql,
    /revoke all on function public\.delete_account_data\(uuid\) from public, anon, authenticated;/i
  )
  assert.match(sql, /grant execute on function public\.delete_account_data\(uuid\) to service_role;/i)
})

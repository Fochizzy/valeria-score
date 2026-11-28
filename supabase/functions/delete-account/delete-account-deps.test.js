import assert from 'node:assert/strict'
import test from 'node:test'

import { createDeleteAccountDeps } from './delete-account-deps.ts'

test('createDeleteAccountDeps wires admin queries to the expected tables and filters', async () => {
  const operations = []

  const admin = {
    from(table) {
      return {
        select(columns) {
          return {
            async eq(field, value) {
              operations.push(['select.eq', table, columns, field, value])
              return {
                data: [{ id: `${table}-1` }],
                error: null,
              }
            },
          }
        },
        delete() {
          return {
            async in(field, values) {
              operations.push(['delete.in', table, field, values])
              return { error: null }
            },
            async eq(field, value) {
              operations.push(['delete.eq', table, field, value])
              return { error: null }
            },
          }
        },
        update(payload) {
          return {
            async eq(field, value) {
              operations.push(['update.eq', table, payload, field, value])
              return { error: null }
            },
          }
        },
      }
    },
    auth: {
      admin: {
        async deleteUser(userId) {
          operations.push(['auth.deleteUser', userId])
          return { error: null }
        },
      },
    },
  }

  const deps = createDeleteAccountDeps(admin)

  assert.deepEqual(await deps.getOwnedSessionIds('user-1'), ['game_sessions-1'])

  await deps.deleteSessionScoresBySessionIds(['session-1'])
  await deps.unlinkGuestProfilesByLinkedUserId('user-1')
  await deps.deleteAuthUserById('user-1')

  assert.deepEqual(operations, [
    ['select.eq', 'game_sessions', 'id', 'created_by', 'user-1'],
    ['delete.in', 'session_scores', 'session_id', ['session-1']],
    ['update.eq', 'guest_profiles', { linked_user_id: null }, 'linked_user_id', 'user-1'],
    ['auth.deleteUser', 'user-1'],
  ])
})

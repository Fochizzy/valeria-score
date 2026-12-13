import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'

test('solo results deduplicate a retry, keep its latest values, create a second game, and target the selected history row', async (t) => {
  const rows = new Map()
  const writes = []
  let loseFirstAcknowledgement = true
  const stubKey = Symbol.for('valeria-test-solo-result-client')
  globalThis[stubKey] = {
    auth: { getUser: async () => ({ data: { user: { id: 'account' } }, error: null }) },
    from: () => ({
      insert: (row) => ({
        select: () => ({
          single: async () => {
            if (rows.has(row.id)) return { error: { code: '23505' } }
            writes.push(['insert', row.id])
            rows.set(row.id, row)
            if (loseFirstAcknowledgement) {
              loseFirstAcknowledgement = false
              throw new Error('Response lost after insert')
            }
            return { data: row }
          },
        }),
      }),
      update: (payload) => {
        const filters = {}
        const write = async () => {
          const row = rows.get(filters.id)
          if (!row || (filters.owner_user_id && row.owner_user_id !== filters.owner_user_id)) {
            return { data: null }
          }
          writes.push(['update', filters.id])
          const updated = { ...row, ...payload, id: filters.id }
          rows.set(filters.id, updated)
          return { data: updated }
        }
        const builder = {
          eq: (column, value) => {
            filters[column] = value
            return builder
          },
          select: () => ({
            single: async () => {
              assert.ok(rows.has(filters.id))
              return write()
            },
            maybeSingle: write,
          }),
        }
        return builder
      },
      select: () => ({
        eq: (_ownerColumn, owner) => ({
          eq: (_idColumn, id) => ({
            maybeSingle: async () => {
              const row = rows.get(id)
              return { data: row?.owner_user_id === owner ? row : null }
            },
          }),
        }),
      }),
    }),
  }
  const repository = new URL('./solo-stats.ts', import.meta.url).href
  const clientModule = `data:text/javascript,${encodeURIComponent(
    "export const supabase = globalThis[Symbol.for('valeria-test-solo-result-client')]"
  )}`
  const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
      if (context.parentURL === repository && specifier === './supabase.ts') {
        return { url: clientModule, shortCircuit: true }
      }
      return nextResolve(specifier, context)
    },
  })
  t.after(() => {
    hooks.deregister()
    delete globalThis[stubKey]
  })

  const { saveSoloGameResult } = await import('./solo-stats.ts')
  const firstId = '10000000-0000-4000-8000-000000000001'
  const secondId = '10000000-0000-4000-8000-000000000002'
  const thirdId = '10000000-0000-4000-8000-000000000003'
  const input = {
    expectedOwnerUserId: 'account',
    playerDukeSlug: null,
    darkLordDukeSlug: null,
    victoryCondition: 'slay_all_monsters',
    winner: 'player',
    resolution: 'player_auto',
    playerTotal: 1,
    darkLordTotal: 0,
    playerInputs: {},
    darkLordInputs: {},
  }

  await assert.rejects(saveSoloGameResult({ ...input, newGameId: firstId }), /Response lost/)
  // The player saw "Save failed", corrected the game, and saved again: the
  // retry lands on the same row and keeps the correction.
  const retried = await saveSoloGameResult({ ...input, newGameId: firstId, playerTotal: 99 })
  assert.equal(retried.id, firstId)
  assert.equal(retried.playerTotal, 99)
  assert.equal(rows.get(firstId).player_total, 99)
  assert.equal(rows.size, 1)

  const second = await saveSoloGameResult({ ...input, newGameId: secondId, playerTotal: 7 })
  assert.equal(second.id, secondId)
  const edited = await saveSoloGameResult({ ...input, id: firstId, playerTotal: 5 })
  assert.equal(edited.playerTotal, 5)
  assert.equal(rows.get(secondId).player_total, 7)
  assert.deepEqual(writes, [
    ['insert', firstId],
    ['update', firstId],
    ['insert', secondId],
    ['update', firstId],
  ])

  // A clashing ID that is not this account's row is never overwritten.
  rows.set(thirdId, { id: thirdId, owner_user_id: 'someone-else', player_total: 3 })
  await assert.rejects(saveSoloGameResult({ ...input, newGameId: thirdId }), { code: '23505' })
  assert.equal(rows.get(thirdId).player_total, 3)
})

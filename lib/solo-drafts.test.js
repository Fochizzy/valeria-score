import assert from 'node:assert/strict'
import test from 'node:test'
import {
  hasSoloDraftProgress,
  loadLegacySoloDraft,
  loadOrStartSoloDraft,
  loadSoloDraft,
  recoverLegacySoloDraft,
  removeSoloDraft,
  removeSoloDraftsForDeletedGame,
  startSoloDraft,
  updateSoloDraft,
} from './solo-drafts.ts'
import { buildSoloDraftFromResult, createEmptySoloDraft } from './solo-mode.ts'

function memoryStorage() {
  const values = new Map()
  return {
    getItem: async (key) => values.get(key) ?? null,
    setItem: async (key, value) => { values.set(key, value) },
    removeItem: async (key) => { values.delete(key) },
  }
}

const account = { ownerUserId: 'a' }
const edit = { ...account, soloGameId: 'past-game' }
const draftWithCondition = () => ({
  ...createEmptySoloDraft(),
  victoryCondition: 'slay_all_monsters',
})

test('a new solo game has a new retry ID and fresh scores after the previous result is saved', async () => {
  const storage = memoryStorage()
  const first = await startSoloDraft(storage, account, draftWithCondition())
  assert.equal(hasSoloDraftProgress(first.draft), true)
  assert.equal((await loadOrStartSoloDraft(storage, account)).id, first.id)
  await removeSoloDraft(storage, account, first.id)
  const second = await startSoloDraft(storage, account)
  assert.notEqual(second.id, first.id)
  assert.equal(second.draft.savedGameId, null)
  assert.equal(hasSoloDraftProgress(second.draft), false)
})

test('history and account changes keep the active draft isolated', async () => {
  const storage = memoryStorage()
  const active = await startSoloDraft(storage, account, draftWithCondition())
  const historical = await startSoloDraft(storage, edit, createEmptySoloDraft())
  const otherAccount = await startSoloDraft(storage, { ownerUserId: 'b' })

  assert.equal(historical.draft.savedGameId, 'past-game')
  assert.notEqual(historical.id, active.id)
  assert.equal(otherAccount.draft.victoryCondition, null)
  await updateSoloDraft(storage, edit, { ...historical, draft: { ...historical.draft, victoryCondition: 'five_stacks_exhausted' } })
  assert.equal((await loadSoloDraft(storage, edit)).draft.victoryCondition, 'five_stacks_exhausted')
  assert.deepEqual(await loadSoloDraft(storage, account), active)
  await removeSoloDraft(storage, edit)
  assert.deepEqual(await loadSoloDraft(storage, account), active)
})

test('replacing a draft blocks late writes and cleanup from the previous screen', async () => {
  const storage = memoryStorage()
  const old = await startSoloDraft(storage, account, draftWithCondition())
  const replacement = startSoloDraft(storage, account)
  const staleWrite = updateSoloDraft(storage, account, old)
  const staleRemoval = removeSoloDraft(storage, account, old.id)
  assert.equal(await staleWrite, false)
  await staleRemoval
  assert.deepEqual(await loadSoloDraft(storage, account), await replacement)
})

test('failed local cleanup preserves the same retry ID', async () => {
  const storage = memoryStorage()
  const saved = await startSoloDraft(storage, account, draftWithCondition())
  const brokenStorage = {
    ...storage,
    async removeItem() { throw new Error('storage unavailable') },
  }
  await assert.rejects(removeSoloDraft(brokenStorage, account, saved.id), /storage unavailable/)
  assert.deepEqual(await loadOrStartSoloDraft(storage, account), saved)
  await removeSoloDraft(storage, account, saved.id)
  assert.equal(await loadSoloDraft(storage, account), null)
})

test('legacy recovery adopts only unfinished games after an explicit request', async () => {
  const storage = memoryStorage()
  const key = 'solo-score-draft/v1'
  const legacy = draftWithCondition()
  await storage.setItem(key, JSON.stringify({ ...legacy, savedGameId: 'old-saved-result' }))
  assert.equal(await loadLegacySoloDraft(storage), null)
  assert.equal(await recoverLegacySoloDraft(storage, account.ownerUserId), false)
  assert.equal(await loadSoloDraft(storage, account), null)

  await storage.setItem(key, JSON.stringify(legacy))
  assert.deepEqual(await loadLegacySoloDraft(storage), legacy)
  assert.equal(await storage.getItem(key), JSON.stringify(legacy))
  assert.equal(await recoverLegacySoloDraft(storage, account.ownerUserId), true)
  assert.equal(await storage.getItem(key), null)
  assert.deepEqual((await loadSoloDraft(storage, account)).draft, legacy)
  assert.equal(await loadSoloDraft(storage, { ownerUserId: 'b' }), null)
})

function savedGame(updatedAt, monsterPoints) {
  return buildSoloDraftFromResult({
    id: 'past-game',
    playerDukeSlug: null,
    darkLordDukeSlug: null,
    victoryCondition: 'slay_all_monsters',
    winner: 'player',
    playerInputs: { monsterPoints },
    darkLordInputs: {},
    updatedAt,
  })
}

// What solo-score's markDraftDirty does to every edit.
function editMonsterPoints(draft, monsterPoints) {
  return { ...draft, player: { ...draft.player, inputs: { ...draft.player.inputs, monsterPoints } }, savedWinner: null, savedAt: null }
}

test('edits to a saved game survive reopening while the server copy is unchanged', async () => {
  const storage = memoryStorage()
  const opened = await loadOrStartSoloDraft(storage, edit, savedGame('2026-12-01T10:00:00Z', 42))
  assert.equal(opened.baseSavedAt, '2026-12-01T10:00:00Z')
  assert.equal(await updateSoloDraft(storage, edit, { id: opened.id, draft: editMonsterPoints(opened.draft, 45) }), true)

  const reopened = await loadOrStartSoloDraft(storage, edit, savedGame('2026-12-01T10:00:00Z', 42))
  assert.equal(reopened.id, opened.id)
  assert.equal(reopened.draft.player.inputs.monsterPoints, 45)
  assert.equal(reopened.draft.savedAt, null)
  assert.equal(reopened.baseSavedAt, '2026-12-01T10:00:00Z')
})

test('edits to a saved game are dropped once the game was saved again elsewhere', async () => {
  const storage = memoryStorage()
  const opened = await loadOrStartSoloDraft(storage, edit, savedGame('2026-12-01T10:00:00Z', 42))
  await updateSoloDraft(storage, edit, { id: opened.id, draft: editMonsterPoints(opened.draft, 45) })

  // Another device saved 50 at T2.
  const reopened = await loadOrStartSoloDraft(storage, edit, savedGame('2026-12-02T09:00:00Z', 50))
  assert.notEqual(reopened.id, opened.id)
  assert.equal(reopened.draft.player.inputs.monsterPoints, 50)
  assert.equal(reopened.baseSavedAt, '2026-12-02T09:00:00Z')
  // The old screen can no longer write its stale edits over the new draft.
  assert.equal(await updateSoloDraft(storage, edit, { id: opened.id, draft: editMonsterPoints(opened.draft, 46) }), false)
})

test('an edit draft without a recorded server version is not trusted', async () => {
  const storage = memoryStorage()
  const key = 'solo-score-draft/v2:a:result:past-game'
  await storage.setItem(key, JSON.stringify({ id: 'old', draft: editMonsterPoints(savedGame('2026-12-01T10:00:00Z', 42), 45) }))
  const reopened = await loadOrStartSoloDraft(storage, edit, savedGame('2026-12-01T10:00:00Z', 42))
  assert.notEqual(reopened.id, 'old')
  assert.equal(reopened.draft.player.inputs.monsterPoints, 42)
})

test('deleting a saved game forgets the new-game draft that could save it again', async () => {
  const storage = memoryStorage()
  // The post-save cleanup failed: the new-game draft still carries the saved
  // game's ID, and an edit draft for it exists too.
  const leftover = await startSoloDraft(storage, account, draftWithCondition())
  const gameId = leftover.id
  await startSoloDraft(storage, { ...account, soloGameId: gameId }, draftWithCondition())

  await removeSoloDraftsForDeletedGame(storage, account.ownerUserId, gameId)
  assert.equal(await loadSoloDraft(storage, account), null)
  assert.equal(await loadSoloDraft(storage, { ...account, soloGameId: gameId }), null)
})

test('deleting a saved game keeps an unrelated new-game draft', async () => {
  const storage = memoryStorage()
  const active = await startSoloDraft(storage, account, draftWithCondition())
  await removeSoloDraftsForDeletedGame(storage, account.ownerUserId, 'some-other-game')
  assert.deepEqual(await loadSoloDraft(storage, account), active)
})

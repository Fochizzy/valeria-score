import { createEmptySoloDraft, normalizeSoloDraft, type SoloDraft } from './solo-mode.ts'

const LEGACY_SOLO_DRAFT_KEY = 'solo-score-draft/v1'

type DraftStorage = {
  getItem: (key: string) => Promise<string | null>
  setItem: (key: string, value: string) => Promise<void>
  removeItem: (key: string) => Promise<void>
}

export type SoloDraftContext = { ownerUserId: string; soloGameId?: string }
// baseSavedAt: for a draft that edits a saved game, the server's updated_at
// for the version the edits started from. Unlike draft.savedAt, which every
// edit clears, it stays set, so a newer save from another device is noticed.
export type StoredSoloDraft = { id: string; draft: SoloDraft; baseSavedAt: string | null }

const draftWrites = new Map<string, Promise<unknown>>()

function storageKey({ ownerUserId, soloGameId }: SoloDraftContext) {
  const accountKey = `solo-score-draft/v2:${encodeURIComponent(ownerUserId)}`
  return soloGameId ? `${accountKey}:result:${encodeURIComponent(soloGameId)}` : `${accountKey}:active`
}

function withDraftKey<T>(context: SoloDraftContext, work: (key: string) => Promise<T>) {
  const key = storageKey(context)
  const previous = draftWrites.get(key) ?? Promise.resolve()
  const operation = previous.catch(() => {}).then(() => work(key))
  draftWrites.set(key, operation)
  return operation.finally(() => {
    if (draftWrites.get(key) === operation) draftWrites.delete(key)
  })
}

export function newSoloGameId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID()

  // The ID prevents duplicate inserts. Database access still depends on account ownership.
  const groups = [8, 4, 4, 4, 12].map((length) =>
    Array.from({ length }, () => Math.floor(Math.random() * 16).toString(16)).join('')
  )
  groups[2] = `4${groups[2].slice(1)}`
  groups[3] = `${(8 + Math.floor(Math.random() * 4)).toString(16)}${groups[3].slice(1)}`
  return groups.join('-')
}

function parseStoredJson(raw: string | null): unknown {
  if (!raw) return null
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

function normalizeForContext(context: SoloDraftContext, value: unknown): SoloDraft {
  const draft = normalizeSoloDraft(value)
  const savedGameId = context.soloGameId ?? null
  return {
    ...draft,
    savedGameId,
    savedWinner: savedGameId ? draft.savedWinner : null,
    savedAt: savedGameId ? draft.savedAt : null,
  }
}

function parseBaseSavedAt(context: SoloDraftContext, value: unknown) {
  return context.soloGameId && typeof value === 'string' && value ? value : null
}

function parseScopedDraft(context: SoloDraftContext, raw: string | null): StoredSoloDraft | null {
  const value = parseStoredJson(raw)
  if (!value || typeof value !== 'object' || !('id' in value) || !('draft' in value)) return null
  if (typeof value.id !== 'string' || !value.id) return null
  const baseSavedAt = parseBaseSavedAt(context, 'baseSavedAt' in value ? value.baseSavedAt : null)
  return { id: value.id, draft: normalizeForContext(context, value.draft), baseSavedAt }
}

export function hasSoloDraftProgress(draft: SoloDraft): boolean {
  return Boolean(
    draft.victoryCondition || draft.player.dukeSlug || draft.darkLord.dukeSlug ||
    Object.values(draft.player.inputs).some((value) => value > 0) ||
    Object.values(draft.darkLord.inputs).some((value) => value > 0)
  )
}

export async function loadLegacySoloDraft(storage: DraftStorage): Promise<SoloDraft | null> {
  const draft = normalizeSoloDraft(parseStoredJson(await storage.getItem(LEGACY_SOLO_DRAFT_KEY)))
  if (draft.savedGameId || draft.savedWinner || draft.savedAt) return null
  return hasSoloDraftProgress(draft) ? draft : null
}

export async function recoverLegacySoloDraft(storage: DraftStorage, ownerUserId: string) {
  const draft = await loadLegacySoloDraft(storage)
  if (!draft) return false
  await startSoloDraft(storage, { ownerUserId }, draft)
  await storage.removeItem(LEGACY_SOLO_DRAFT_KEY)
  return true
}

export function loadSoloDraft(storage: DraftStorage, context: SoloDraftContext) {
  return withDraftKey(context, async (key) => parseScopedDraft(context, await storage.getItem(key)))
}

async function writeNewDraft(storage: DraftStorage, key: string, context: SoloDraftContext, draft: SoloDraft) {
  const normalized = normalizeForContext(context, draft)
  const record: StoredSoloDraft = {
    id: newSoloGameId(),
    draft: normalized,
    baseSavedAt: parseBaseSavedAt(context, normalized.savedAt),
  }
  await storage.setItem(key, JSON.stringify(record))
  return record
}

export function startSoloDraft(storage: DraftStorage, context: SoloDraftContext, draft = createEmptySoloDraft()) {
  return withDraftKey(context, (key) => writeNewDraft(storage, key, context, draft))
}

// For a saved game, `draft` is built from the row just loaded from the server.
// Local edits are kept only while they still start from that version; once
// the game has been saved since (on another device, or by this one after the
// draft was left behind), the edits are stale and the server copy wins.
export function loadOrStartSoloDraft(storage: DraftStorage, context: SoloDraftContext, draft = createEmptySoloDraft()) {
  return withDraftKey(context, async (key) => {
    const current = parseScopedDraft(context, await storage.getItem(key))
    const staleResult = Boolean(context.soloGameId) && current?.baseSavedAt !== (draft.savedAt ?? null)
    if (current && !staleResult) return current
    return writeNewDraft(storage, key, context, draft)
  })
}

export function updateSoloDraft(
  storage: DraftStorage,
  context: SoloDraftContext,
  { id, draft }: Pick<StoredSoloDraft, 'id' | 'draft'>
) {
  return withDraftKey(context, async (key) => {
    const current = parseScopedDraft(context, await storage.getItem(key))
    if (current?.id !== id) return false
    const record: StoredSoloDraft = {
      id,
      draft: normalizeForContext(context, draft),
      baseSavedAt: current.baseSavedAt,
    }
    await storage.setItem(key, JSON.stringify(record))
    return true
  })
}

export function removeSoloDraft(storage: DraftStorage, context: SoloDraftContext, id?: string) {
  return withDraftKey(context, async (key) => {
    if (id && parseScopedDraft(context, await storage.getItem(key))?.id !== id) return
    await storage.removeItem(key)
  })
}

/**
 * After a saved solo game is deleted, forget every draft that could bring it
 * back: its edit draft, and the account's new-game draft when that draft's
 * retry ID is the deleted game's ID (the post-save cleanup failed, or the app
 * closed before it ran). Saving that draft would insert the game again.
 */
export async function removeSoloDraftsForDeletedGame(
  storage: DraftStorage,
  ownerUserId: string,
  soloGameId: string
) {
  const results = await Promise.allSettled([
    removeSoloDraft(storage, { ownerUserId, soloGameId }),
    removeSoloDraft(storage, { ownerUserId }, soloGameId),
  ])
  const failure = results.find((result) => result.status === 'rejected')
  if (failure) throw failure.reason
}

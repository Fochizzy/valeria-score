import type { DukeCard } from '../data/cards'
import { normalizeScoreInputs, type ScoreInputs } from './scoring.ts'
import type { ExistingScoreRow, SaveScoreOptions } from './scores.ts'
import {
  buildScoreCompareRoute,
  buildScoreSaveOptions,
  resolveLoadedScoreState,
  resolveScoreSaveAttempt,
  resolveScoreSessionId,
} from './score-screen-state.ts'

type ScoreLoadOptions = {
  guestMode: boolean
  guestProfileId: string | null
  guestEntryId: string | null
}

type LoadScoreScreenExistingStateInput = {
  routeSessionId: string
  initialSlug: string | null
  dukeCards: Pick<DukeCard, 'slug'>[]
  scoreLoadOptions: ScoreLoadOptions
}

type LoadScoreScreenExistingStateDeps = {
  getActiveSessionId: () => Promise<string | null | undefined>
  loadMyExistingScore: (
    sessionId: string,
    options: ScoreLoadOptions
  ) => Promise<ExistingScoreRow | null>
}

type SaveScoreScreenInput = {
  routeSessionId: string
  selectedDukeSlug: string
  isLocked: boolean
  isGuestMode: boolean
  guestName: string
  guestProfileId: string
  guestEntryId: string
  inputs: ScoreInputs
  totalScore: number
  joinCode: string
}

type SaveScoreScreenDeps = {
  getActiveSessionId: () => Promise<string | null | undefined>
  getCurrentUserId: () => Promise<string>
  saveMyScore: (
    sessionId: string,
    dukeSlug: string,
    inputs: ScoreInputs,
    totalScore: number,
    options?: SaveScoreOptions
  ) => Promise<void>
  triggerSaveImpact?: () => Promise<void>
  getNowIso?: () => string
}

export async function loadScoreScreenExistingState(
  input: LoadScoreScreenExistingStateInput,
  deps: LoadScoreScreenExistingStateDeps
) {
  const storedSessionId = await deps.getActiveSessionId()
  const sessionId = resolveScoreSessionId(input.routeSessionId, storedSessionId)

  if (!sessionId) {
    return null
  }

  const existing = await deps.loadMyExistingScore(sessionId, input.scoreLoadOptions)

  if (!existing) {
    return null
  }

  return resolveLoadedScoreState({
    initialSlug: input.initialSlug,
    existingScore: {
      duke_slug: existing.duke_slug,
      inputs: normalizeScoreInputs(existing.inputs),
      updated_at: existing.updated_at,
      game_locked: existing.game_locked,
    },
    hasSavedDukeAvailable: Boolean(
      existing.duke_slug && input.dukeCards.some((duke) => duke.slug === existing.duke_slug)
    ),
  })
}

export async function saveScoreScreen(
  input: SaveScoreScreenInput,
  deps: SaveScoreScreenDeps
) {
  const storedSessionId = await deps.getActiveSessionId()
  const saveAttempt = resolveScoreSaveAttempt({
    routeSessionId: input.routeSessionId,
    storedSessionId,
    selectedDukeSlug: input.selectedDukeSlug,
    isLocked: input.isLocked,
  })

  if (saveAttempt.kind !== 'ready') {
    return saveAttempt
  }

  if (deps.triggerSaveImpact) {
    await deps.triggerSaveImpact()
  }

  let ownerUserId: string | null = null

  if (input.isGuestMode) {
    ownerUserId = await deps.getCurrentUserId()
  }

  await deps.saveMyScore(
    saveAttempt.sessionId,
    input.selectedDukeSlug,
    input.inputs,
    input.totalScore,
    buildScoreSaveOptions({
      isGuestMode: input.isGuestMode,
      guestName: input.guestName,
      guestProfileId: input.guestProfileId,
      guestEntryId: input.guestEntryId,
      ownerUserId,
    })
  )

  return {
    kind: 'saved' as const,
    lastSavedAt: deps.getNowIso ? deps.getNowIso() : new Date().toISOString(),
    compareRoute: buildScoreCompareRoute(saveAttempt.sessionId, input.joinCode),
  }
}

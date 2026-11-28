import type { ScoreInputs } from './scoring'

type RawScoreRouteParams = {
  selectedSlug?: string
  sessionId?: string
  joinCode?: string
  guestMode?: string
  guestName?: string
  guestEntryId?: string
  guestProfileId?: string
}

type ResolveScoreSaveButtonStateInput = {
  selectedDukeSlug: string
  saving: boolean
  loadingExisting: boolean
  isGuestMode: boolean
}

type ResolveLoadedScoreStateInput = {
  initialSlug: string | null
  existingScore:
    | {
        duke_slug?: string | null
        inputs: ScoreInputs
        updated_at?: string | null
        game_locked?: boolean | null
      }
    | null
  hasSavedDukeAvailable: boolean
}

type ResolveScoreScreenStateInput = {
  loadingExisting: boolean
  isLocked: boolean
}

type ConfirmScoreResetInput = {
  isLocked: boolean
  hasAnyInputs: boolean
}

type ScoreResetAction =
  | {
      kind: 'blocked'
      title: string
      message: string
    }
  | {
      kind: 'clear'
    }
  | {
      kind: 'confirm'
      title: string
      message: string
    }

type ResolveScoreSaveAttemptInput = {
  routeSessionId: string | null | undefined
  storedSessionId: string | null | undefined
  selectedDukeSlug: string | null | undefined
  isLocked: boolean
}

type ScoreSaveAttempt =
  | {
      kind: 'missing-session'
      title: string
      message: string
      redirectToHome: true
    }
  | {
      kind: 'missing-duke'
      title: string
      message: string
      redirectToHome: false
    }
  | {
      kind: 'locked'
      title: string
      message: string
      redirectToHome: false
    }
  | {
      kind: 'ready'
      sessionId: string
    }

function normalizeText(value: string | null | undefined) {
  return String(value ?? '').trim()
}

export function normalizeScoreRouteParams(params: RawScoreRouteParams) {
  const selectedSlug = normalizeText(params.selectedSlug)

  return {
    selectedSlug: selectedSlug || null,
    sessionId: normalizeText(params.sessionId),
    joinCode: normalizeText(params.joinCode),
    isGuestMode: normalizeText(params.guestMode) === '1',
    guestName: normalizeText(params.guestName),
    guestEntryId: normalizeText(params.guestEntryId),
    guestProfileId: normalizeText(params.guestProfileId),
  }
}

export function resolveScoreSessionId(
  routeSessionId: string | null | undefined,
  storedSessionId: string | null | undefined
) {
  return normalizeText(routeSessionId) || normalizeText(storedSessionId) || ''
}

export function resolveScoreSaveButtonState({
  selectedDukeSlug,
  saving,
  loadingExisting,
  isGuestMode,
}: ResolveScoreSaveButtonStateInput) {
  const hasSelectedDuke = Boolean(normalizeText(selectedDukeSlug))

  return {
    disabled: !hasSelectedDuke || saving || loadingExisting,
    label: !hasSelectedDuke
      ? 'Select Duke'
      : saving
      ? 'Saving...'
      : isGuestMode
      ? 'Save Guest Score'
      : 'Save My Score',
  }
}

export function resolveLoadedScoreState({
  initialSlug,
  existingScore,
  hasSavedDukeAvailable,
}: ResolveLoadedScoreStateInput) {
  if (!existingScore) {
    return null
  }

  return {
    selectedSlug:
      hasSavedDukeAvailable && normalizeText(existingScore.duke_slug)
        ? normalizeText(existingScore.duke_slug)
        : normalizeText(initialSlug) || null,
    inputs: existingScore.inputs,
    lastSavedAt: normalizeText(existingScore.updated_at),
    isLocked: Boolean(existingScore.game_locked),
  }
}

export function resolveScoreScreenState({
  loadingExisting,
  isLocked,
}: ResolveScoreScreenStateInput) {
  return {
    heroStateLabel: isLocked ? 'Locked' : 'Not Locked Yet',
    showLoadingCard: loadingExisting,
    showLockedCard: !loadingExisting && isLocked,
    showSaveButton: !isLocked,
    showLockedSummary: isLocked,
    showChangeDukeButton: !isLocked,
    contentPointerEvents: isLocked ? ('none' as const) : ('auto' as const),
    shouldDimContent: isLocked,
  }
}

export function shouldConfirmScoreReset({
  isLocked,
  hasAnyInputs,
}: ConfirmScoreResetInput) {
  return !isLocked && hasAnyInputs
}

export function normalizeScoreInputValue(value: number) {
  return Math.max(0, Math.floor(value))
}

export function resolveScoreResetAction({
  isLocked,
  hasAnyInputs,
}: ConfirmScoreResetInput): ScoreResetAction {
  if (isLocked) {
    return {
      kind: 'blocked',
      title: 'Game finished',
      message: 'This score is locked because the game has already been finished.',
    }
  }

  if (!hasAnyInputs) {
    return {
      kind: 'clear',
    }
  }

  return {
    kind: 'confirm',
    title: 'Clear all inputs?',
    message: 'This will reset every scoring value on the screen.',
  }
}

export function resolveScoreSaveAttempt({
  routeSessionId,
  storedSessionId,
  selectedDukeSlug,
  isLocked,
}: ResolveScoreSaveAttemptInput): ScoreSaveAttempt {
  const sessionId = resolveScoreSessionId(routeSessionId, storedSessionId)

  if (!sessionId) {
    return {
      kind: 'missing-session',
      title: 'Missing session',
      message: 'Start or join a session before scoring.',
      redirectToHome: true,
    }
  }

  if (!normalizeText(selectedDukeSlug)) {
    return {
      kind: 'missing-duke',
      title: 'Select a duke',
      message: 'Choose a duke before saving your score.',
      redirectToHome: false,
    }
  }

  if (isLocked) {
    return {
      kind: 'locked',
      title: 'Game finished',
      message: 'This score is already locked because the game was finished.',
      redirectToHome: false,
    }
  }

  return {
    kind: 'ready',
    sessionId,
  }
}

export function buildScoreCompareRoute(sessionId: string, joinCode: string) {
  return {
    pathname: '/compare' as const,
    params: {
      sessionId,
      joinCode,
    },
  }
}

export function buildScoreLoadOptions(input: {
  isGuestMode: boolean
  guestProfileId: string
  guestEntryId: string
}) {
  return {
    guestMode: input.isGuestMode,
    guestProfileId: input.guestProfileId || null,
    guestEntryId: input.guestEntryId || null,
  }
}

export function buildScoreSaveOptions(input: {
  isGuestMode: boolean
  guestName: string
  guestProfileId: string
  guestEntryId: string
  ownerUserId: string | null
}) {
  return {
    guestMode: input.isGuestMode,
    guestName: input.guestName || null,
    guestProfileId: input.guestProfileId || null,
    guestEntryId: input.guestEntryId || null,
    ownerUserId: input.ownerUserId,
    lockScore: false,
    includedInStats: false,
  }
}

import assert from 'node:assert/strict'
import test from 'node:test'

import { createEmptyInputs } from './scoring.ts'
import {
  buildScoreCompareRoute,
  normalizeScoreInputValue,
  normalizeScoreRouteParams,
  resolveLoadedScoreState,
  resolveScoreResetAction,
  resolveScoreSaveButtonState,
  resolveScoreSaveAttempt,
  resolveScoreScreenState,
  resolveScoreSessionId,
  shouldConfirmScoreReset,
} from './score-screen-state.ts'

test('normalizeScoreRouteParams keeps the route-derived score identity stable', () => {
  assert.deepEqual(
    normalizeScoreRouteParams({
      selectedSlug: 'cornelius_the_dreamer',
      sessionId: 'session-1',
      joinCode: 'ABCD12',
      guestMode: '1',
      guestName: 'Guest Player',
      guestEntryId: 'entry-1',
      guestProfileId: 'guest-1',
    }),
    {
      selectedSlug: 'cornelius_the_dreamer',
      sessionId: 'session-1',
      joinCode: 'ABCD12',
      isGuestMode: true,
      guestName: 'Guest Player',
      guestEntryId: 'entry-1',
      guestProfileId: 'guest-1',
    }
  )
})

test('resolveScoreSessionId prefers the route session and falls back to storage', () => {
  assert.equal(resolveScoreSessionId('route-session', 'stored-session'), 'route-session')
  assert.equal(resolveScoreSessionId('', 'stored-session'), 'stored-session')
  assert.equal(resolveScoreSessionId(undefined, undefined), '')
})

test('resolveScoreSaveButtonState preserves the current score button copy', () => {
  assert.deepEqual(
    resolveScoreSaveButtonState({
      selectedDukeSlug: '',
      saving: false,
      loadingExisting: false,
      isGuestMode: false,
    }),
    {
      disabled: true,
      label: 'Select Duke',
    }
  )

  assert.deepEqual(
    resolveScoreSaveButtonState({
      selectedDukeSlug: 'cornelius_the_dreamer',
      saving: true,
      loadingExisting: false,
      isGuestMode: false,
    }),
    {
      disabled: true,
      label: 'Saving...',
    }
  )

  assert.deepEqual(
    resolveScoreSaveButtonState({
      selectedDukeSlug: 'cornelius_the_dreamer',
      saving: false,
      loadingExisting: false,
      isGuestMode: true,
    }),
    {
      disabled: false,
      label: 'Save Guest Score',
    }
  )
})

test('resolveLoadedScoreState preserves saved score metadata while falling back to the initial duke when needed', () => {
  const savedInputs = createEmptyInputs()
  savedInputs.gold = 3

  assert.deepEqual(
    resolveLoadedScoreState({
      initialSlug: 'aguilar_the_gilded_knight',
      existingScore: {
        duke_slug: 'cornelius_the_dreamer',
        inputs: savedInputs,
        updated_at: '2026-04-22T18:00:00.000Z',
        game_locked: true,
      },
      hasSavedDukeAvailable: true,
    }),
    {
      selectedSlug: 'cornelius_the_dreamer',
      inputs: savedInputs,
      lastSavedAt: '2026-04-22T18:00:00.000Z',
      isLocked: true,
    }
  )

  assert.deepEqual(
    resolveLoadedScoreState({
      initialSlug: 'aguilar_the_gilded_knight',
      existingScore: {
        duke_slug: 'cornelius_the_dreamer',
        inputs: savedInputs,
        updated_at: '2026-04-22T18:00:00.000Z',
        game_locked: false,
      },
      hasSavedDukeAvailable: false,
    }),
    {
      selectedSlug: 'aguilar_the_gilded_knight',
      inputs: savedInputs,
      lastSavedAt: '2026-04-22T18:00:00.000Z',
      isLocked: false,
    }
  )

  assert.equal(
    resolveLoadedScoreState({
      initialSlug: 'aguilar_the_gilded_knight',
      existingScore: null,
      hasSavedDukeAvailable: false,
    }),
    null
  )
})

test('resolveScoreScreenState keeps the loading and locked render states stable', () => {
  assert.deepEqual(
    resolveScoreScreenState({
      loadingExisting: true,
      isLocked: false,
    }),
    {
      heroStateLabel: 'Not Locked Yet',
      showLoadingCard: true,
      showLockedCard: false,
      showSaveButton: true,
      showLockedSummary: false,
      showChangeDukeButton: true,
      contentPointerEvents: 'auto',
      shouldDimContent: false,
    }
  )

  assert.deepEqual(
    resolveScoreScreenState({
      loadingExisting: false,
      isLocked: true,
    }),
    {
      heroStateLabel: 'Locked',
      showLoadingCard: false,
      showLockedCard: true,
      showSaveButton: false,
      showLockedSummary: true,
      showChangeDukeButton: false,
      contentPointerEvents: 'none',
      shouldDimContent: true,
    }
  )
})

test('shouldConfirmScoreReset matches the current reset rules', () => {
  assert.equal(
    shouldConfirmScoreReset({
      isLocked: false,
      hasAnyInputs: true,
    }),
    true
  )

  assert.equal(
    shouldConfirmScoreReset({
      isLocked: false,
      hasAnyInputs: false,
    }),
    false
  )

  assert.equal(
    shouldConfirmScoreReset({
      isLocked: true,
      hasAnyInputs: true,
    }),
    false
  )
})

test('normalizeScoreInputValue floors values and prevents negatives', () => {
  assert.equal(normalizeScoreInputValue(4.9), 4)
  assert.equal(normalizeScoreInputValue(-3), 0)
})

test('resolveScoreResetAction preserves the blocked, clear, and confirm reset flows', () => {
  assert.deepEqual(
    resolveScoreResetAction({
      isLocked: true,
      hasAnyInputs: true,
    }),
    {
      kind: 'blocked',
      title: 'Game finished',
      message: 'This score is locked because the game has already been finished.',
    }
  )

  assert.deepEqual(
    resolveScoreResetAction({
      isLocked: false,
      hasAnyInputs: false,
    }),
    {
      kind: 'clear',
    }
  )

  assert.deepEqual(
    resolveScoreResetAction({
      isLocked: false,
      hasAnyInputs: true,
    }),
    {
      kind: 'confirm',
      title: 'Clear all inputs?',
      message: 'This will reset every scoring value on the screen.',
    }
  )
})

test('resolveScoreSaveAttempt keeps the pre-save guardrails stable', () => {
  assert.deepEqual(
    resolveScoreSaveAttempt({
      routeSessionId: '',
      storedSessionId: '',
      selectedDukeSlug: 'cornelius_the_dreamer',
      isLocked: false,
    }),
    {
      kind: 'missing-session',
      title: 'Missing session',
      message: 'Start or join a session before scoring.',
      redirectToHome: true,
    }
  )

  assert.deepEqual(
    resolveScoreSaveAttempt({
      routeSessionId: 'session-1',
      storedSessionId: '',
      selectedDukeSlug: '',
      isLocked: false,
    }),
    {
      kind: 'missing-duke',
      title: 'Select a duke',
      message: 'Choose a duke before saving your score.',
      redirectToHome: false,
    }
  )

  assert.deepEqual(
    resolveScoreSaveAttempt({
      routeSessionId: 'session-1',
      storedSessionId: '',
      selectedDukeSlug: 'cornelius_the_dreamer',
      isLocked: true,
    }),
    {
      kind: 'locked',
      title: 'Game finished',
      message: 'This score is already locked because the game was finished.',
      redirectToHome: false,
    }
  )

  assert.deepEqual(
    resolveScoreSaveAttempt({
      routeSessionId: '',
      storedSessionId: 'stored-session',
      selectedDukeSlug: 'cornelius_the_dreamer',
      isLocked: false,
    }),
    {
      kind: 'ready',
      sessionId: 'stored-session',
    }
  )
})

test('buildScoreCompareRoute keeps the compare navigation params stable', () => {
  assert.deepEqual(buildScoreCompareRoute('session-1', 'ABCD12'), {
    pathname: '/compare',
    params: {
      sessionId: 'session-1',
      joinCode: 'ABCD12',
    },
  })
})

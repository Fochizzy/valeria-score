import assert from 'node:assert/strict'
import test from 'node:test'

import { createEmptyInputs } from './scoring.ts'
import {
  loadScoreScreenExistingState,
  saveScoreScreen,
} from './score-screen-controller.ts'

test('loadScoreScreenExistingState returns null when no session can be resolved', async () => {
  const result = await loadScoreScreenExistingState(
    {
      routeSessionId: '',
      initialSlug: 'aguilar_the_gilded_knight',
      dukeCards: [{ slug: 'aguilar_the_gilded_knight' }],
      scoreLoadOptions: {
        guestMode: false,
        guestProfileId: null,
        guestEntryId: null,
      },
    },
    {
      getActiveSessionId: async () => '',
      loadMyExistingScore: async () => {
        throw new Error('loadMyExistingScore should not be called without a session')
      },
    }
  )

  assert.equal(result, null)
})

test('loadScoreScreenExistingState preserves the loaded score state for an available saved duke', async () => {
  const inputs = createEmptyInputs()
  inputs.gold = 4

  const result = await loadScoreScreenExistingState(
    {
      routeSessionId: 'session-1',
      initialSlug: 'aguilar_the_gilded_knight',
      dukeCards: [
        { slug: 'aguilar_the_gilded_knight' },
        { slug: 'cornelius_the_dreamer' },
      ],
      scoreLoadOptions: {
        guestMode: true,
        guestProfileId: 'guest-1',
        guestEntryId: 'entry-1',
      },
    },
    {
      getActiveSessionId: async () => 'stored-session',
      loadMyExistingScore: async (sessionId, options) => {
        assert.equal(sessionId, 'session-1')
        assert.deepEqual(options, {
          guestMode: true,
          guestProfileId: 'guest-1',
          guestEntryId: 'entry-1',
        })

        return {
          id: 'score-1',
          duke_slug: 'cornelius_the_dreamer',
          total_score: 10,
          inputs,
          updated_at: '2026-04-22T18:00:00.000Z',
          guest_name: 'Guest Player',
          is_guest: true,
          guest_profile_id: 'guest-1',
          game_locked: true,
        }
      },
    }
  )

  assert.deepEqual(result, {
    selectedSlug: 'cornelius_the_dreamer',
    inputs,
    lastSavedAt: '2026-04-22T18:00:00.000Z',
    isLocked: true,
  })
})

test('loadScoreScreenExistingState falls back to the initial duke when the saved duke is unavailable', async () => {
  const inputs = createEmptyInputs()
  inputs.gold = 1

  const result = await loadScoreScreenExistingState(
    {
      routeSessionId: 'session-1',
      initialSlug: 'aguilar_the_gilded_knight',
      dukeCards: [{ slug: 'aguilar_the_gilded_knight' }],
      scoreLoadOptions: {
        guestMode: false,
        guestProfileId: null,
        guestEntryId: null,
      },
    },
    {
      getActiveSessionId: async () => '',
      loadMyExistingScore: async () => ({
        id: 'score-1',
        duke_slug: 'cornelius_the_dreamer',
        total_score: 10,
        inputs,
        updated_at: '2026-04-22T18:00:00.000Z',
        guest_name: null,
        is_guest: false,
        guest_profile_id: null,
        game_locked: false,
      }),
    }
  )

  assert.deepEqual(result, {
    selectedSlug: 'aguilar_the_gilded_knight',
    inputs,
    lastSavedAt: '2026-04-22T18:00:00.000Z',
    isLocked: false,
  })
})

test('saveScoreScreen returns the existing blocked save state when no session is available', async () => {
  const result = await saveScoreScreen(
    {
      routeSessionId: '',
      selectedDukeSlug: 'cornelius_the_dreamer',
      isLocked: false,
      isGuestMode: false,
      guestName: '',
      guestProfileId: '',
      guestEntryId: '',
      inputs: createEmptyInputs(),
      totalScore: 0,
      joinCode: 'ABCD12',
    },
    {
      getActiveSessionId: async () => '',
      getCurrentUserId: async () => {
        throw new Error('getCurrentUserId should not run for blocked saves')
      },
      saveMyScore: async () => {
        throw new Error('saveMyScore should not run for blocked saves')
      },
    }
  )

  assert.deepEqual(result, {
    kind: 'missing-session',
    title: 'Missing session',
    message: 'Start or join a session before scoring.',
    redirectToHome: true,
  })
})

test('saveScoreScreen preserves the guest save flow, impact feedback, and compare navigation', async () => {
  const calls = []
  const inputs = createEmptyInputs()
  inputs.gold = 3

  const result = await saveScoreScreen(
    {
      routeSessionId: 'session-1',
      selectedDukeSlug: 'cornelius_the_dreamer',
      isLocked: false,
      isGuestMode: true,
      guestName: 'Guest Player',
      guestProfileId: 'guest-1',
      guestEntryId: 'entry-1',
      inputs,
      totalScore: 12,
      joinCode: 'ABCD12',
    },
    {
      getActiveSessionId: async () => 'stored-session',
      getCurrentUserId: async () => {
        calls.push('getCurrentUserId')
        return 'user-1'
      },
      triggerSaveImpact: async () => {
        calls.push('triggerSaveImpact')
      },
      saveMyScore: async (sessionId, dukeSlug, payloadInputs, totalScore, options) => {
        calls.push(['saveMyScore', sessionId, dukeSlug, payloadInputs, totalScore, options])
      },
      getNowIso: () => '2026-04-22T19:00:00.000Z',
    }
  )

  assert.deepEqual(calls, [
    'triggerSaveImpact',
    'getCurrentUserId',
    [
      'saveMyScore',
      'session-1',
      'cornelius_the_dreamer',
      inputs,
      12,
      {
        guestMode: true,
        guestName: 'Guest Player',
        guestProfileId: 'guest-1',
        guestEntryId: 'entry-1',
        ownerUserId: 'user-1',
        lockScore: false,
        includedInStats: false,
      },
    ],
  ])

  assert.deepEqual(result, {
    kind: 'saved',
    lastSavedAt: '2026-04-22T19:00:00.000Z',
    compareRoute: {
      pathname: '/compare',
      params: {
        sessionId: 'session-1',
        joinCode: 'ABCD12',
      },
    },
  })
})

test('saveScoreScreen skips guest owner lookup for normal player saves', async () => {
  let getCurrentUserIdCalled = false

  const result = await saveScoreScreen(
    {
      routeSessionId: 'session-1',
      selectedDukeSlug: 'cornelius_the_dreamer',
      isLocked: false,
      isGuestMode: false,
      guestName: '',
      guestProfileId: '',
      guestEntryId: '',
      inputs: createEmptyInputs(),
      totalScore: 0,
      joinCode: 'ABCD12',
    },
    {
      getActiveSessionId: async () => '',
      getCurrentUserId: async () => {
        getCurrentUserIdCalled = true
        return 'user-1'
      },
      saveMyScore: async () => undefined,
      getNowIso: () => '2026-04-22T19:00:00.000Z',
    }
  )

  assert.equal(getCurrentUserIdCalled, false)
  assert.equal(result.kind, 'saved')
})

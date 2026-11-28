import assert from 'node:assert/strict'
import test from 'node:test'

import {
  buildGuestPlayerProfileMeta,
  buildGuestPlayerScoreRoute,
  normalizeGuestPlayerRouteParams,
  prepareGuestPlayerCreateInput,
  validateGuestPlayerSearch,
} from './guest-player-screen-state.ts'

test('guest-player route and search helpers preserve current param and search behavior', () => {
  assert.deepEqual(
    normalizeGuestPlayerRouteParams({
      sessionId: 'session-1',
      joinCode: 'ABC123',
    }),
    {
      sessionId: 'session-1',
      joinCode: 'ABC123',
    }
  )

  assert.deepEqual(validateGuestPlayerSearch(''), {
    playerId: '',
    error: {
      title: 'Missing Player ID',
      message: 'Enter a Player ID first.',
    },
  })

  assert.deepEqual(validateGuestPlayerSearch('ab c-1'), {
    playerId: 'ABC-1',
    error: null,
  })
})

test('guest-player create helper preserves current validation copy', () => {
  assert.deepEqual(
    prepareGuestPlayerCreateInput({
      displayName: '',
      playerId: 'ABC123',
    }),
    {
      value: null,
      error: {
        title: 'Missing name',
        message: 'Enter a player name first.',
      },
    }
  )

  assert.deepEqual(
    prepareGuestPlayerCreateInput({
      displayName: 'Guest',
      playerId: '',
    }),
    {
      value: null,
      error: {
        title: 'Missing Player ID',
        message: 'Enter a Player ID for the guest player.',
      },
    }
  )

  assert.deepEqual(
    prepareGuestPlayerCreateInput({
      displayName: 'Guest',
      playerId: 'AB',
    }),
    {
      value: null,
      error: {
        title: 'Player ID too short',
        message: 'Use at least 3 characters.',
      },
    }
  )

  assert.deepEqual(
    prepareGuestPlayerCreateInput({
      displayName: '  Guest Name  ',
      playerId: 'ab_c-1',
    }),
    {
      value: {
        displayName: 'Guest Name',
        publicPlayerId: 'AB_C-1',
      },
      error: null,
    }
  )
})

test('guest-player route and profile meta helpers preserve score handoff details', () => {
  assert.equal(
    buildGuestPlayerProfileMeta({
      public_player_id: 'GUEST01',
    }),
    'Player ID: GUEST01'
  )

  assert.deepEqual(
    buildGuestPlayerScoreRoute(
      {
        id: 'guest-1',
        display_name: 'Guest Name',
      },
      {
        sessionId: 'session-1',
        joinCode: 'ABC123',
      }
    ),
    {
      pathname: '/score',
      params: {
        sessionId: 'session-1',
        joinCode: 'ABC123',
        guestMode: '1',
        guestName: 'Guest Name',
        guestProfileId: 'guest-1',
      },
    }
  )
})

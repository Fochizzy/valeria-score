import assert from 'node:assert/strict'
import test from 'node:test'

import {
  buildManagedGuestDeleteLabel,
  buildManagedSessionSubtitle,
  buildManagedSessionTitle,
  buildManageDataSummary,
} from './manage-data-screen-state.ts'

test('buildManageDataSummary preserves guest and session counts', () => {
  assert.deepEqual(
    buildManageDataSummary({
      guestProfiles: [
        { id: 'guest-1', display_name: 'Guest One', public_player_id: 'GUEST01' },
        { id: 'guest-2', display_name: 'Guest Two', public_player_id: 'GUEST02' },
      ],
      ownedSessions: [{ id: 'session-1', join_code: 'ABC123' }],
    }),
    {
      guestCount: 2,
      sessionCount: 1,
    }
  )
})

test('manage-data label helpers preserve existing guest and session copy', () => {
  assert.equal(
    buildManagedGuestDeleteLabel({
      id: 'guest-1',
      display_name: 'Guest One',
      public_player_id: 'GUEST01',
    }),
    'Guest One (GUEST01)'
  )

  assert.equal(
    buildManagedSessionTitle({
      id: 'session-1',
      join_code: 'ABC123',
    }),
    'Code ABC123'
  )

  assert.equal(
    buildManagedSessionTitle({
      id: 'session-2',
      join_code: null,
    }),
    'Owned Session'
  )

  assert.equal(
    buildManagedSessionSubtitle({
      id: 'session-1',
      join_code: 'ABC123',
    }),
    'session-1'
  )
})

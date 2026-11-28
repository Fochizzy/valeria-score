import assert from 'node:assert/strict'
import test from 'node:test'

import { createEmptyInputs } from './scoring.ts'
import {
  buildScorePayload,
  mapExistingScoreRow,
  resolveScoreLookupContext,
} from './score-persistence-state.ts'

test('resolveScoreLookupContext preserves guest-entry priority and player fallback', () => {
  assert.deepEqual(
    resolveScoreLookupContext({
      guestMode: true,
      guestEntryId: 'entry-1',
      guestProfileId: 'guest-1',
      userId: 'user-1',
      ownerUserId: null,
    }),
    {
      lookup: {
        kind: 'guest',
        updateOnly: true,
        eqFilters: [
          { field: 'id', value: 'entry-1' },
          { field: 'owner_user_id', value: 'user-1' },
        ],
      },
      missingIdentityMessage: 'Guest score requires a guest player.',
    }
  )

  assert.deepEqual(
    resolveScoreLookupContext({
      guestMode: false,
      guestEntryId: null,
      guestProfileId: null,
      userId: 'user-1',
      ownerUserId: null,
    }),
    {
      lookup: {
        kind: 'player',
        updateOnly: false,
        eqFilters: [{ field: 'user_id', value: 'user-1' }],
      },
      missingIdentityMessage: 'No authenticated user',
    }
  )
})

test('buildScorePayload preserves the current guest and player row shapes', () => {
  const guestPayload = buildScorePayload({
    sessionId: 'session-1',
    dukeSlug: 'cornelius_the_dreamer',
    inputs: {
      ...createEmptyInputs(),
      gold: 3,
    },
    totalScore: 12,
    updatedAt: '2026-04-22T18:00:00.000Z',
    lockScore: false,
    includedInStats: false,
    guestMode: true,
    userId: 'user-1',
    ownerUserId: null,
    guestName: 'Guest Player',
    guestProfileId: 'guest-1',
  })

  assert.equal(guestPayload.user_id, null)
  assert.equal(guestPayload.owner_user_id, 'user-1')
  assert.equal(guestPayload.is_guest, true)
  assert.equal(guestPayload.guest_name, 'Guest Player')
  assert.equal(guestPayload.guest_profile_id, 'guest-1')

  const playerPayload = buildScorePayload({
    sessionId: 'session-1',
    dukeSlug: 'cornelius_the_dreamer',
    inputs: createEmptyInputs(),
    totalScore: 0,
    updatedAt: '2026-04-22T18:00:00.000Z',
    lockScore: true,
    includedInStats: true,
    guestMode: false,
    userId: 'user-1',
    ownerUserId: null,
    guestName: null,
    guestProfileId: null,
  })

  assert.equal(playerPayload.user_id, 'user-1')
  assert.equal(playerPayload.owner_user_id, null)
  assert.equal(playerPayload.is_guest, false)
  assert.equal(playerPayload.guest_name, null)
  assert.equal(playerPayload.guest_profile_id, null)
  assert.equal(playerPayload.game_locked, true)
  assert.equal(playerPayload.included_in_stats, true)
})

test('mapExistingScoreRow normalizes database values into the public score record shape', () => {
  const record = mapExistingScoreRow({
    id: 7,
    duke_slug: 'cornelius_the_dreamer',
    total_score: 31,
    inputs: { vp: 7, gold: 0 },
    updated_at: '2026-04-22T18:00:00.000Z',
    guest_name: null,
    is_guest: 0,
    guest_profile_id: null,
    game_locked: 1,
  })

  assert.equal(record.id, '7')
  assert.equal(record.duke_slug, 'cornelius_the_dreamer')
  assert.equal(record.total_score, 31)
  assert.equal(record.inputs.vp, 7)
  assert.equal(record.inputs.gold, 0)
  assert.equal(record.inputs.magic, 0)
  assert.equal(record.game_locked, true)
  assert.equal(record.is_guest, false)
  assert.equal(record.guest_profile_id, null)
})

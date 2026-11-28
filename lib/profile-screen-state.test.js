import assert from 'node:assert/strict'
import test from 'node:test'

import {
  buildProfileGuestStats,
  buildProfileHistory,
  buildProfileSummary,
  formatProfileDate,
} from './profile-screen-state.ts'

test('buildProfileHistory preserves score ordering, rank math, and newest-first history', () => {
  const result = buildProfileHistory(
    [
      {
        session_id: 'session-1',
        user_id: 'user-1',
        guest_profile_id: null,
        duke_slug: 'cornelius_the_dreamer',
        total_score: 18,
        updated_at: '2026-04-22T18:00:00.000Z',
      },
      {
        session_id: 'session-2',
        user_id: 'user-1',
        guest_profile_id: null,
        duke_slug: 'aguilar_the_gilded_knight',
        total_score: 28,
        updated_at: '2026-04-23T18:00:00.000Z',
      },
    ],
    [
      {
        session_id: 'session-1',
        user_id: 'user-1',
        guest_profile_id: null,
        duke_slug: 'cornelius_the_dreamer',
        total_score: 18,
        updated_at: '2026-04-22T18:00:00.000Z',
      },
      {
        session_id: 'session-1',
        user_id: 'user-2',
        guest_profile_id: null,
        duke_slug: 'aguilar_the_gilded_knight',
        total_score: 24,
        updated_at: '2026-04-22T18:00:00.000Z',
      },
      {
        session_id: 'session-2',
        user_id: 'user-1',
        guest_profile_id: null,
        duke_slug: 'aguilar_the_gilded_knight',
        total_score: 28,
        updated_at: '2026-04-23T18:00:00.000Z',
      },
      {
        session_id: 'session-2',
        user_id: 'user-3',
        guest_profile_id: null,
        duke_slug: 'cornelius_the_dreamer',
        total_score: 12,
        updated_at: '2026-04-23T18:00:00.000Z',
      },
    ]
  )

  assert.deepEqual(result, [
    {
      sessionId: 'session-2',
      dukeSlug: 'aguilar_the_gilded_knight',
      totalScore: 28,
      rank: 1,
      playerCount: 2,
      updatedAt: '2026-04-23T18:00:00.000Z',
    },
    {
      sessionId: 'session-1',
      dukeSlug: 'cornelius_the_dreamer',
      totalScore: 18,
      rank: 2,
      playerCount: 2,
      updatedAt: '2026-04-22T18:00:00.000Z',
    },
  ])
})

test('buildProfileGuestStats preserves wins, losses, favorite duke, and total games', () => {
  const result = buildProfileGuestStats(
    [
      {
        id: 'guest-1',
        display_name: 'Table Guest',
        contact_email: null,
        public_player_id: 'GUEST01',
      },
    ],
    [
      {
        session_id: 'session-1',
        user_id: null,
        guest_profile_id: 'guest-1',
        duke_slug: 'cornelius_the_dreamer',
        total_score: 24,
        updated_at: '2026-04-22T18:00:00.000Z',
      },
      {
        session_id: 'session-2',
        user_id: null,
        guest_profile_id: 'guest-1',
        duke_slug: 'cornelius_the_dreamer',
        total_score: 10,
        updated_at: '2026-04-23T18:00:00.000Z',
      },
    ],
    [
      {
        session_id: 'session-1',
        user_id: null,
        guest_profile_id: 'guest-1',
        duke_slug: 'cornelius_the_dreamer',
        total_score: 24,
        updated_at: '2026-04-22T18:00:00.000Z',
      },
      {
        session_id: 'session-1',
        user_id: 'user-1',
        guest_profile_id: null,
        duke_slug: 'aguilar_the_gilded_knight',
        total_score: 20,
        updated_at: '2026-04-22T18:00:00.000Z',
      },
      {
        session_id: 'session-2',
        user_id: null,
        guest_profile_id: 'guest-1',
        duke_slug: 'cornelius_the_dreamer',
        total_score: 10,
        updated_at: '2026-04-23T18:00:00.000Z',
      },
      {
        session_id: 'session-2',
        user_id: 'user-2',
        guest_profile_id: null,
        duke_slug: 'aguilar_the_gilded_knight',
        total_score: 14,
        updated_at: '2026-04-23T18:00:00.000Z',
      },
    ]
  )

  assert.deepEqual(result, {
    'guest-1': {
      wins: 1,
      losses: 1,
      topDuke: 'cornelius_the_dreamer',
      totalGames: 2,
    },
  })
})

test('buildProfileSummary and formatProfileDate preserve old profile presentation math', () => {
  assert.deepEqual(
    buildProfileSummary([
      {
        sessionId: 'session-1',
        dukeSlug: 'cornelius_the_dreamer',
        totalScore: 24,
        rank: 1,
        playerCount: 2,
        updatedAt: '2026-04-22T18:00:00.000Z',
      },
      {
        sessionId: 'session-2',
        dukeSlug: 'cornelius_the_dreamer',
        totalScore: 18,
        rank: 2,
        playerCount: 2,
        updatedAt: '2026-04-23T18:00:00.000Z',
      },
    ]),
    {
      totalGames: 2,
      wins: 1,
      losses: 1,
      averageFinish: '1.50',
      topDukes: [['cornelius_the_dreamer', 2]],
    }
  )

  assert.equal(formatProfileDate('bad-date'), 'Unknown date')
})

import assert from 'node:assert/strict'
import test from 'node:test'

import { buildCompareEntries } from './compare-screen-data.ts'

test('buildCompareEntries preserves user and guest labels and compare ordering', () => {
  const result = buildCompareEntries(
    [
      {
        id: 'score-1',
        session_id: 'session-1',
        user_id: 'user-1',
        owner_user_id: null,
        guest_name: null,
        is_guest: false,
        total_score: 21,
        game_locked: true,
        duke_slug: 'cornelius_the_dreamer',
        placement: 2,
        is_winner: false,
      },
      {
        id: 'score-2',
        session_id: 'session-1',
        user_id: null,
        owner_user_id: 'user-1',
        guest_name: 'Table Guest',
        is_guest: true,
        total_score: 29,
        game_locked: false,
        duke_slug: 'aguilar_the_gilded_knight',
        placement: 1,
        is_winner: true,
      },
    ],
    [
      {
        id: 'user-1',
        display_name: 'Izzy',
        public_player_id: 'IZZY01',
      },
    ]
  )

  assert.deepEqual(result, [
    {
      id: 'score-2',
      scoreId: 'score-2',
      label: 'Table Guest',
      playerId: null,
      totalScore: 29,
      locked: false,
      isGuest: true,
      userId: null,
      dukeSlug: 'aguilar_the_gilded_knight',
      dukeName: 'Aguilar the Gilded Knight',
      placement: 1,
      isWinner: true,
    },
    {
      id: 'score-1',
      scoreId: 'score-1',
      label: 'Izzy',
      playerId: 'IZZY01',
      totalScore: 21,
      locked: true,
      isGuest: false,
      userId: 'user-1',
      dukeSlug: 'cornelius_the_dreamer',
      dukeName: 'Cornelius the Dreamer',
      placement: 2,
      isWinner: false,
    },
  ])
})

import assert from 'node:assert/strict'
import test from 'node:test'

import {
  collectDukeStatsPlayerKeys,
  resolveDukeStatsRows,
} from './duke-stats-data.ts'

test('collectDukeStatsPlayerKeys preserves unique user and guest lookups', () => {
  assert.deepEqual(
    collectDukeStatsPlayerKeys([
      {
        duke_slug: 'cornelius_the_dreamer',
        games_played: 4,
        avg_score: 17,
        avg_score_per_player: 4,
        win_percentage: 25,
        second_percentage: 25,
        third_percentage: 25,
        best_score: 24,
        most_wins_player_type: 'user',
        most_wins_player_key: 'user-1',
        wins_with_duke: 2,
        best_avg_player_type: 'guest',
        best_avg_player_key: 'guest-1',
        avg_with_duke: 18,
      },
      {
        duke_slug: 'aguilar_the_gilded_knight',
        games_played: 3,
        avg_score: 14,
        avg_score_per_player: 3.5,
        win_percentage: 33,
        second_percentage: 0,
        third_percentage: 33,
        best_score: 20,
        most_wins_player_type: 'user',
        most_wins_player_key: 'user-1',
        wins_with_duke: 1,
        best_avg_player_type: 'guest',
        best_avg_player_key: 'guest-2',
        avg_with_duke: 16,
      },
    ]),
    {
      userIds: ['user-1'],
      guestIds: ['guest-1', 'guest-2'],
    }
  )
})

test('resolveDukeStatsRows preserves duke labels and named player callouts', () => {
  const result = resolveDukeStatsRows(
    [
      {
        duke_slug: '',
        games_played: 4,
        avg_score: 17,
        avg_score_per_player: 4,
        win_percentage: 25,
        second_percentage: 25,
        third_percentage: 25,
        best_score: 24,
        most_wins_player_type: 'user',
        most_wins_player_key: 'user-1',
        wins_with_duke: 2,
        best_avg_player_type: 'guest',
        best_avg_player_key: 'guest-1',
        avg_with_duke: 18,
      },
      {
        duke_slug: 'aguilar_the_gilded_knight',
        games_played: 3,
        avg_score: 14,
        avg_score_per_player: 3.5,
        win_percentage: 33,
        second_percentage: 0,
        third_percentage: 33,
        best_score: 20,
        most_wins_player_type: null,
        most_wins_player_key: null,
        wins_with_duke: 0,
        best_avg_player_type: null,
        best_avg_player_key: null,
        avg_with_duke: null,
      },
    ],
    [
      {
        id: 'user-1',
        display_name: 'Izzy',
      },
    ],
    [
      {
        id: 'guest-1',
        display_name: 'Table Guest',
        public_player_id: 'GUEST01',
      },
    ]
  )

  assert.deepEqual(result, [
    {
      duke_slug: '',
      games_played: 4,
      avg_score: 17,
      avg_score_per_player: 4,
      win_percentage: 25,
      second_percentage: 25,
      third_percentage: 25,
      best_score: 24,
      most_wins_player_type: 'user',
      most_wins_player_key: 'user-1',
      wins_with_duke: 2,
      best_avg_player_type: 'guest',
      best_avg_player_key: 'guest-1',
      avg_with_duke: 18,
      most_wins_player_name: 'Izzy',
      best_avg_player_name: 'Table Guest (GUEST01)',
      duke_name: 'No Duke Selected',
    },
    {
      duke_slug: 'aguilar_the_gilded_knight',
      games_played: 3,
      avg_score: 14,
      avg_score_per_player: 3.5,
      win_percentage: 33,
      second_percentage: 0,
      third_percentage: 33,
      best_score: 20,
      most_wins_player_type: null,
      most_wins_player_key: null,
      wins_with_duke: 0,
      best_avg_player_type: null,
      best_avg_player_key: null,
      avg_with_duke: null,
      most_wins_player_name: '-',
      best_avg_player_name: '-',
      duke_name: 'Aguilar the Gilded Knight',
    },
  ])
})

import assert from 'node:assert/strict'
import test from 'node:test'

import { buildDukeStatsScreenState } from './duke-stats-screen-state.ts'

const rows = [
  {
    duke_slug: 'cornelius_the_dreamer',
    duke_name: 'Cornelius the Dreamer',
    games_played: 4,
    avg_score: 17,
    avg_score_per_player: 4,
    win_percentage: 25,
    second_percentage: 25,
    third_percentage: 25,
    best_score: 24,
    most_wins_player_type: 'user',
    most_wins_player_key: 'user-1',
    most_wins_player_name: 'Izzy',
    wins_with_duke: 2,
    best_avg_player_type: 'guest',
    best_avg_player_key: 'guest-1',
    best_avg_player_name: 'Table Guest (GUEST01)',
    avg_with_duke: 18,
  },
  {
    duke_slug: 'aguilar_the_gilded_knight',
    duke_name: 'Aguilar the Gilded Knight',
    games_played: 3,
    avg_score: 14,
    avg_score_per_player: 3.5,
    win_percentage: 33,
    second_percentage: 0,
    third_percentage: 33,
    best_score: 20,
    most_wins_player_type: null,
    most_wins_player_key: null,
    most_wins_player_name: '-',
    wins_with_duke: 0,
    best_avg_player_type: null,
    best_avg_player_key: null,
    best_avg_player_name: '-',
    avg_with_duke: null,
  },
]

test('buildDukeStatsScreenState preserves the unfiltered leaderboard and summary', () => {
  assert.deepEqual(buildDukeStatsScreenState(rows, ''), {
    filteredRows: rows,
    summary: rows[0],
  })
})

test('buildDukeStatsScreenState filters against duke names, slugs, and named player callouts', () => {
  assert.deepEqual(buildDukeStatsScreenState(rows, 'aguilar'), {
    filteredRows: [rows[1]],
    summary: rows[1],
  })

  assert.deepEqual(buildDukeStatsScreenState(rows, 'guest01'), {
    filteredRows: [rows[0]],
    summary: rows[0],
  })
})

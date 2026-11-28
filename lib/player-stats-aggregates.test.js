import assert from 'node:assert/strict'
import test from 'node:test'

import {
  buildPlayerAggregates,
  buildPlayerDukeAggregates,
  filterPlayers,
  getPlayerEntityKey,
} from './player-stats-aggregates.ts'

test('getPlayerEntityKey preserves guest-first identity and user fallback', () => {
  assert.equal(
    getPlayerEntityKey({
      user_id: null,
      owner_user_id: 'user-1',
      guest_name: 'Guest',
      guest_profile_id: 'guest-1',
      is_guest: true,
      duke_slug: 'cornelius_the_dreamer',
      total_score: 10,
      placement: 1,
      is_winner: true,
      included_in_stats: true,
      updated_at: '2026-04-22T18:00:00.000Z',
    }),
    'guest:guest-1'
  )

  assert.equal(
    getPlayerEntityKey({
      user_id: 'user-1',
      owner_user_id: null,
      guest_name: null,
      guest_profile_id: null,
      is_guest: false,
      duke_slug: 'cornelius_the_dreamer',
      total_score: 10,
      placement: 1,
      is_winner: true,
      included_in_stats: true,
      updated_at: '2026-04-22T18:00:00.000Z',
    }),
    'user:user-1'
  )
})

test('buildPlayerAggregates preserves the current user and guest leaderboard math', () => {
  const result = buildPlayerAggregates(
    [
      {
        user_id: 'user-1',
        owner_user_id: null,
        guest_name: null,
        guest_profile_id: null,
        is_guest: false,
        duke_slug: 'cornelius_the_dreamer',
        total_score: 20,
        placement: 1,
        is_winner: true,
        included_in_stats: true,
        updated_at: '2026-04-22T18:00:00.000Z',
      },
      {
        user_id: 'user-1',
        owner_user_id: null,
        guest_name: null,
        guest_profile_id: null,
        is_guest: false,
        duke_slug: 'aguilar_the_gilded_knight',
        total_score: 10,
        placement: 2,
        is_winner: false,
        included_in_stats: true,
        updated_at: '2026-04-22T18:00:00.000Z',
      },
      {
        user_id: null,
        owner_user_id: 'user-1',
        guest_name: 'Table Guest',
        guest_profile_id: 'guest-1',
        is_guest: true,
        duke_slug: 'cornelius_the_dreamer',
        total_score: 12,
        placement: 3,
        is_winner: false,
        included_in_stats: true,
        updated_at: '2026-04-22T18:00:00.000Z',
      },
    ],
    [
      {
        id: 'user-1',
        display_name: 'Izzy',
        public_player_id: 'IZZY01',
      },
    ],
    [
      {
        id: 'guest-1',
        display_name: 'Guest Player',
        public_player_id: 'GUEST01',
      },
    ]
  )

  assert.deepEqual(result, [
    {
      player_key: 'user:user-1',
      player_name: 'Izzy',
      public_player_id: 'IZZY01',
      player_type: 'user',
      games_played: 2,
      wins: 1,
      avg_score: 15,
      avg_finish: 1.5,
    },
    {
      player_key: 'guest:guest-1',
      player_name: 'Guest Player',
      public_player_id: 'GUEST01',
      player_type: 'guest',
      games_played: 1,
      wins: 0,
      avg_score: 12,
      avg_finish: 3,
    },
  ])
})

test('filterPlayers matches against name and public player id', () => {
  const players = [
    { player_name: 'Izzy', public_player_id: 'IZZY01' },
    { player_name: 'Guest Player', public_player_id: 'GUEST01' },
  ]

  assert.deepEqual(filterPlayers(players, 'izz'), [{ player_name: 'Izzy', public_player_id: 'IZZY01' }])
  assert.deepEqual(filterPlayers(players, 'guest01'), [
    { player_name: 'Guest Player', public_player_id: 'GUEST01' },
  ])
})

test('buildPlayerDukeAggregates preserves the selected-player duke breakdown math', () => {
  const result = buildPlayerDukeAggregates(
    [
      {
        user_id: 'user-1',
        owner_user_id: null,
        guest_name: null,
        guest_profile_id: null,
        is_guest: false,
        duke_slug: 'cornelius_the_dreamer',
        total_score: 20,
        placement: 1,
        is_winner: true,
        included_in_stats: true,
        updated_at: '2026-04-22T18:00:00.000Z',
      },
      {
        user_id: 'user-1',
        owner_user_id: null,
        guest_name: null,
        guest_profile_id: null,
        is_guest: false,
        duke_slug: 'cornelius_the_dreamer',
        total_score: 10,
        placement: 2,
        is_winner: false,
        included_in_stats: true,
        updated_at: '2026-04-22T18:00:00.000Z',
      },
      {
        user_id: 'user-1',
        owner_user_id: null,
        guest_name: null,
        guest_profile_id: null,
        is_guest: false,
        duke_slug: 'aguilar_the_gilded_knight',
        total_score: 15,
        placement: 3,
        is_winner: false,
        included_in_stats: true,
        updated_at: '2026-04-22T18:00:00.000Z',
      },
    ],
    'user:user-1'
  )

  assert.deepEqual(result, [
    {
      duke_slug: 'cornelius_the_dreamer',
      games_played: 2,
      wins: 1,
      avg_score: 15,
      avg_finish: 1.5,
    },
    {
      duke_slug: 'aguilar_the_gilded_knight',
      games_played: 1,
      wins: 0,
      avg_score: 15,
      avg_finish: 3,
    },
  ])
})

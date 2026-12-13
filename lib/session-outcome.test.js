import assert from 'node:assert/strict'
import test from 'node:test'

import {
  compareByScoreRank,
  hasStoredOutcome,
  resolveIsWinner,
  resolvePlacement,
  tableSize,
} from './session-outcome.ts'

const SAVED = '2026-12-10T10:00:00.000Z'

// A 30-30 tie the host broke in favour of the row whose id sorts last, which
// a re-rank by score, save time and id would credit to the other row.
const tieBroken = [
  { id: 'aaaa', score_total: 30, updated_at: SAVED, placement: 2, is_winner: false },
  { id: 'ffff', score_total: 30, updated_at: SAVED, placement: 1, is_winner: true },
  { id: 'bbbb', score_total: 10, updated_at: SAVED, placement: 3, is_winner: false },
]

test('the stored tiebreak result wins over the score order', () => {
  const [lowerId, chosen, third] = tieBroken
  assert.equal(resolveIsWinner(chosen, tieBroken), true)
  assert.equal(resolveIsWinner(lowerId, tieBroken), false)
  assert.equal(resolvePlacement(chosen, tieBroken), 1)
  assert.equal(resolvePlacement(lowerId, tieBroken), 2)
  assert.equal(resolvePlacement(third, tieBroken), 3)
})

test('a stored result needs no other seats', () => {
  const [, chosen] = tieBroken
  assert.equal(resolveIsWinner(chosen, []), true)
  assert.equal(resolvePlacement(chosen, []), 1)
  assert.equal(hasStoredOutcome(chosen), true)
})

test('a tied player the host did not pick is not a winner', () => {
  // The old category-card rule counted every player on the top score as a winner.
  const winners = tieBroken.filter((row) => resolveIsWinner(row, tieBroken))
  assert.deepEqual(winners.map((row) => row.id), ['ffff'])
})

test('a stored winner with a score of 0 still counts', () => {
  const zero = [
    { id: 'x', score_total: 0, placement: 1, is_winner: true },
    { id: 'y', score_total: 0, placement: 2, is_winner: false },
  ]
  assert.equal(resolveIsWinner(zero[0], zero), true)
})

test('is_winner alone, or placement alone, is enough', () => {
  assert.equal(resolveIsWinner({ id: 'a', score_total: 1, is_winner: true }, []), true)
  assert.equal(resolveIsWinner({ id: 'a', score_total: 1, placement: 1 }, []), true)
  assert.equal(resolveIsWinner({ id: 'a', score_total: 99, placement: 2 }, []), false)
  assert.equal(hasStoredOutcome({ id: 'a', score_total: 1, is_winner: false }), true)
  assert.equal(hasStoredOutcome({ id: 'a', score_total: 1, placement: 3 }), true)
})

test('rows without a stored result are ranked like the server fallback', () => {
  const legacy = [
    { id: 'c', score_total: 20, updated_at: '2026-01-01T10:00:05.000Z' },
    { id: 'b', score_total: 20, updated_at: '2026-01-01T10:00:01.000Z' },
    { id: 'a', score_total: 20, updated_at: null },
    { id: 'z', score_total: 40, updated_at: '2026-01-01T10:00:09.000Z' },
    { id: 'd', score_total: null, updated_at: '2026-01-01T09:00:00.000Z' },
  ]
  // Score high to low, then the earlier save, rows without a save time last,
  // then id; a missing score counts as 0.
  const order = [...legacy].sort(compareByScoreRank).map((row) => row.id)
  assert.deepEqual(order, ['z', 'b', 'c', 'a', 'd'])
  assert.equal(resolvePlacement(legacy[1], legacy), 2)
  assert.equal(resolveIsWinner(legacy[3], legacy), true)
  assert.equal(resolveIsWinner(legacy[1], legacy), false)
})

test('equal scores and save times fall back to row id', () => {
  const rows = [
    { id: 'm', score_total: 5, updated_at: SAVED },
    { id: 'k', score_total: 5, updated_at: SAVED },
  ]
  assert.equal(resolvePlacement(rows[1], rows), 1)
  assert.equal(resolvePlacement(rows[0], rows), 2)
})

test('an invalid stored placement is ignored', () => {
  const rows = [
    { id: 'a', score_total: 10, placement: 0 },
    { id: 'b', score_total: 5, placement: null },
  ]
  assert.equal(hasStoredOutcome(rows[0]), false)
  assert.equal(resolvePlacement(rows[0], rows), 1)
})

test('the row is ranked even when the session rows leave it out', () => {
  const row = { id: 'me', score_total: 12 }
  assert.equal(resolvePlacement(row, [{ id: 'other', score_total: 20 }]), 2)
  assert.equal(resolvePlacement(row, []), 1)
  assert.equal(resolveIsWinner(row, []), true)
})

test('playerKeyForRow keys stat-counting seats only', async () => {
  const { playerKeyForRow } = await import('./player-key.ts')
  assert.equal(playerKeyForRow({ owner_user_id: 'u', guest_profile_id: null }), 'user:u')
  assert.equal(playerKeyForRow({ owner_user_id: 'u', guest_profile_id: 'g' }), 'guest:g')
  assert.equal(playerKeyForRow({ owner_user_id: null, guest_profile_id: null }), null)
  assert.equal(playerKeyForRow({ owner_user_id: 'u', guest_profile_id: null, included_in_stats: true }), 'user:u')
  // A guest seat detached from a deleted account keeps the host as owner but
  // is out of stats; it must not merge into the host's key.
  assert.equal(playerKeyForRow({ owner_user_id: 'host', guest_profile_id: null, included_in_stats: false }), null)
})

test('tableSize counts every seat, like the server view', () => {
  // A departed seat (no owner, out of stats) still sat at the table.
  const departed = [
    { id: 'h', score_total: 20, placement: 2 },
    { id: 'p', score_total: 10, placement: 3 },
    { id: 'q', score_total: 40, placement: 1 },
  ]
  assert.equal(tableSize(departed), 3)
  // The winner's seat was deleted after the finish: placements 2 and 3 remain.
  assert.equal(tableSize(departed.slice(0, 2)), 3)
  // A deleted 2nd place in a 4-seat game: placements 1, 3, 4 remain.
  assert.equal(tableSize([{ id: 'a', score_total: 9, placement: 1 }, { id: 'b', score_total: 5, placement: 3 }, { id: 'c', score_total: 1, placement: 4 }]), 4)
  // Rows without stored placements count as seats; a repeated row counts once.
  const legacy = { id: 'x', score_total: 3 }
  assert.equal(tableSize([legacy, legacy, { id: 'y', score_total: 1 }]), 2)
  assert.equal(tableSize([]), 0)
})

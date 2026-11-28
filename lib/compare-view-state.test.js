import assert from 'node:assert/strict'
import test from 'node:test'

import {
  buildCompareResultsShareMessage,
  resolveCompareActionState,
  resolveCompareLeader,
} from './compare-view-state.ts'

function createEntry(overrides = {}) {
  return {
    id: 'score-1',
    scoreId: 'score-1',
    label: 'Izzy',
    playerId: 'IZZY01',
    totalScore: 24,
    locked: false,
    isGuest: false,
    userId: 'user-1',
    dukeSlug: 'cornelius_the_dreamer',
    dukeName: 'Cornelius the Dreamer',
    placement: 1,
    isWinner: true,
    ...overrides,
  }
}

test('resolveCompareLeader keeps the first sorted compare row as leader', () => {
  const leader = createEntry()
  const trailing = createEntry({ id: 'score-2', placement: 2, isWinner: false })

  assert.equal(resolveCompareLeader([leader, trailing]), leader)
  assert.equal(resolveCompareLeader([]), null)
})

test('resolveCompareActionState preserves the old share and finish button rules', () => {
  assert.deepEqual(
    resolveCompareActionState({
      entries: [createEntry()],
      sharing: false,
      finishing: false,
    }),
    {
      canShare: true,
      canFinish: true,
    }
  )

  assert.deepEqual(
    resolveCompareActionState({
      entries: [],
      sharing: false,
      finishing: false,
    }),
    {
      canShare: false,
      canFinish: false,
    }
  )
})

test('buildCompareResultsShareMessage preserves the compare share summary text', () => {
  assert.equal(
    buildCompareResultsShareMessage([
      createEntry(),
      createEntry({
        id: 'score-2',
        scoreId: 'score-2',
        label: 'Guest Player',
        playerId: null,
        placement: 2,
        isWinner: false,
        isGuest: true,
        totalScore: 18,
        dukeName: 'Aguilar the Gilded Knight',
      }),
    ]),
    [
      'Valeria Results',
      '',
      '1. Winner Izzy (IZZY01) - 24 - Cornelius the Dreamer',
      '2. Guest Player - 18 - Aguilar the Gilded Knight',
    ].join('\n')
  )
})

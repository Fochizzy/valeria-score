import assert from 'node:assert/strict'
import test from 'node:test'

import {
  buildCreateSessionSectionMeta,
  buildCreateSessionTimestampLabel,
  formatCreateSessionDate,
} from './create-session-screen-state.ts'

test('create-session state helpers preserve count and empty-state copy', () => {
  assert.deepEqual(
    buildCreateSessionSectionMeta([]),
    {
      countLabel: '0 open',
      emptyTitle: 'No active sessions',
      emptyText: 'Create a new session to start scoring.',
    }
  )

  assert.equal(
    buildCreateSessionSectionMeta([
      {
        id: 'session-1',
        join_code: 'ABC123',
        created_at: '2026-04-22T18:00:00.000Z',
        created_by: 'user-1',
        player_count: 2,
        locked_count: 1,
        total_entries: 2,
      },
      {
        id: 'session-2',
        join_code: 'DEF456',
        created_at: '2026-04-22T19:00:00.000Z',
        created_by: 'user-1',
        player_count: 3,
        locked_count: 0,
        total_entries: 1,
      },
    ]).countLabel,
    '2 open'
  )
})

test('create-session date helpers preserve fallback and created prefix', () => {
  assert.equal(formatCreateSessionDate('bad-date'), 'Recently')
  assert.equal(buildCreateSessionTimestampLabel('bad-date'), 'Created Recently')
  assert.notEqual(formatCreateSessionDate('2026-04-22T18:00:00.000Z'), 'Recently')
})

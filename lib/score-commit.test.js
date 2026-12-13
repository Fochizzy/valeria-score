import assert from 'node:assert/strict'
import test from 'node:test'

import {
  GAME_FINISHED_SQLSTATE,
  GameFinishedError,
  isGameFinishedWriteError,
  isUniqueViolation,
} from './postgres-errors.ts'
import {
  SCORE_NOT_SAVED_MESSAGE,
  commitScoreRow,
  updateUnlockedScoreRowOrThrow,
} from './score-commit.ts'

function uniqueViolation() {
  return Object.assign(new Error('duplicate key value violates unique constraint'), {
    code: '23505',
  })
}

// Records every call so each test can assert the exact write sequence.
function buildDeps(overrides = {}) {
  const calls = []
  const deps = {
    findExistingId: async () => {
      calls.push('find')
      return null
    },
    insertRow: async () => {
      calls.push('insert')
      return { id: 'inserted' }
    },
    updateUnlockedRow: async (rowId) => {
      calls.push(`update:${rowId}`)
      return { id: rowId }
    },
    isRowLocked: async (rowId) => {
      calls.push(`locked?:${rowId}`)
      return false
    },
    ...overrides,
  }
  return { deps, calls }
}

test('commitScoreRow updates the existing seat row', async () => {
  const { deps, calls } = buildDeps({
    findExistingId: async () => {
      calls.push('find')
      return 'row-1'
    },
  })

  assert.deepEqual(await commitScoreRow(deps), { id: 'row-1' })
  assert.deepEqual(calls, ['find', 'update:row-1'])
})

test('commitScoreRow inserts on a first save', async () => {
  const { deps, calls } = buildDeps()

  assert.deepEqual(await commitScoreRow(deps), { id: 'inserted' })
  assert.deepEqual(calls, ['find', 'insert'])
})

test('commitScoreRow turns a lost first-save race into an update of the winning row', async () => {
  let finds = 0
  const { deps, calls } = buildDeps({
    findExistingId: async () => {
      calls.push('find')
      finds += 1
      return finds === 1 ? null : 'row-from-other-tap'
    },
    insertRow: async () => {
      calls.push('insert')
      throw uniqueViolation()
    },
  })

  assert.deepEqual(await commitScoreRow(deps), { id: 'row-from-other-tap' })
  assert.deepEqual(calls, ['find', 'insert', 'find', 'update:row-from-other-tap'])
})

test('commitScoreRow rethrows a unique violation when no row can be found afterwards', async () => {
  const { deps } = buildDeps({
    insertRow: async () => {
      throw uniqueViolation()
    },
  })

  await assert.rejects(commitScoreRow(deps), (error) => isUniqueViolation(error))
})

test('commitScoreRow rethrows other insert failures without retrying', async () => {
  const { deps, calls } = buildDeps({
    insertRow: async () => {
      calls.push('insert')
      throw new Error('new row violates row-level security policy')
    },
  })

  await assert.rejects(commitScoreRow(deps), /row-level security/)
  assert.deepEqual(calls, ['find', 'insert'])
})

test('commitScoreRow reports a game-finished error when the row was locked under it', async () => {
  const { deps, calls } = buildDeps({
    findExistingId: async () => {
      calls.push('find')
      return 'row-1'
    },
    updateUnlockedRow: async (rowId) => {
      calls.push(`update:${rowId}`)
      return null
    },
    isRowLocked: async (rowId) => {
      calls.push(`locked?:${rowId}`)
      return true
    },
  })

  await assert.rejects(commitScoreRow(deps), (error) => {
    assert.ok(error instanceof GameFinishedError)
    assert.ok(isGameFinishedWriteError(error))
    return true
  })
  assert.deepEqual(calls, ['find', 'update:row-1', 'locked?:row-1'])
})

test('commitScoreRow reports a plain failure when an unlocked row could not be updated', async () => {
  const { deps } = buildDeps({
    findExistingId: async () => 'row-1',
    updateUnlockedRow: async () => null,
    isRowLocked: async () => false,
  })

  await assert.rejects(commitScoreRow(deps), (error) => {
    assert.equal(error.message, SCORE_NOT_SAVED_MESSAGE)
    assert.equal(isGameFinishedWriteError(error), false)
    return true
  })
})

test('a first-save retry confirms whether the competing seat was already locked', async () => {
  let finds = 0
  const { deps, calls } = buildDeps({
    findExistingId: async () => {
      calls.push('find')
      finds += 1
      return finds === 1 ? null : 'guest-entry'
    },
    insertRow: async () => {
      calls.push('insert')
      throw uniqueViolation()
    },
    updateUnlockedRow: async (rowId) => {
      calls.push(`update:${rowId}`)
      return null
    },
    isRowLocked: async (rowId) => {
      calls.push(`locked?:${rowId}`)
      return true
    },
  })

  await assert.rejects(commitScoreRow(deps), isGameFinishedWriteError)
  assert.deepEqual(calls, ['find', 'insert', 'find', 'update:guest-entry', 'locked?:guest-entry'])
})

test('an autosave to a newly locked seat returns the same error as a submitted score', async () => {
  const { deps, calls } = buildDeps({
    updateUnlockedRow: async (rowId) => {
      calls.push(`update:${rowId}`)
      return null
    },
    isRowLocked: async (rowId) => {
      calls.push(`locked?:${rowId}`)
      return true
    },
  })

  await assert.rejects(updateUnlockedScoreRowOrThrow('guest-entry', deps), isGameFinishedWriteError)
  assert.deepEqual(calls, ['update:guest-entry', 'locked?:guest-entry'])
})

test('commitScoreRow passes a server game-finished error straight through', async () => {
  const serverError = {
    code: GAME_FINISHED_SQLSTATE,
    message: 'This game is finished. Ask the host to reopen it before changing scores.',
  }
  const { deps } = buildDeps({
    insertRow: async () => {
      throw serverError
    },
  })

  await assert.rejects(commitScoreRow(deps), (error) => {
    assert.equal(error, serverError)
    assert.ok(isGameFinishedWriteError(error))
    return true
  })
})

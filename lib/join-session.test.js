import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'

import {
  JOIN_SESSION_RPC,
  normalizeJoinCode,
  parseJoinedSession,
  requireJoinCode,
} from './join-session.ts'

const sessionsSource = fs.readFileSync(path.join(process.cwd(), 'lib', 'sessions.ts'), 'utf8')
const createSessionSource = fs.readFileSync(
  path.join(process.cwd(), 'lib', 'create-session.ts'),
  'utf8'
)

test('normalizeJoinCode upper-cases and strips separators', () => {
  assert.equal(normalizeJoinCode(' ab-c 12d '), 'ABC12D')
})

test('requireJoinCode accepts exactly six letters or digits', () => {
  assert.equal(requireJoinCode('abc123'), 'ABC123')
  assert.throws(() => requireJoinCode('ABC12'), /6-character join code/)
  assert.throws(() => requireJoinCode('ABC1234'), /6-character join code/)
})

test('parseJoinedSession reads the RPC payload and treats anything else as not found', () => {
  assert.deepEqual(
    parseJoinedSession({ id: 'session-1', join_code: 'ABC123', created_by: 'host-1' }),
    { id: 'session-1', join_code: 'ABC123', created_by: 'host-1' }
  )
  assert.equal(parseJoinedSession(null), null)
  assert.equal(parseJoinedSession([]), null)
  assert.equal(parseJoinedSession({ join_code: 'ABC123' }), null)
})

test('joinSessionByCode joins through the RPC instead of reading game_sessions by code', () => {
  assert.equal(JOIN_SESSION_RPC, 'join_session_by_code')
  assert.match(
    sessionsSource,
    /supabase\.rpc\(JOIN_SESSION_RPC, {\s*p_join_code: normalizedCode,\s*}\)/
  )
  // The direct lookup by code and the direct self-insert are both gone: the
  // RLS migration stops returning other tables' rows and refuses the insert.
  assert.doesNotMatch(sessionsSource, /\.eq\('join_code'/)
  assert.doesNotMatch(sessionsSource, /from\('session_players'\)\s*\.insert/)
})

test('createGameSession retries with a fresh join code on a unique violation', () => {
  assert.match(
    createSessionSource,
    /if \(sessionError\) {\s*if \(isUniqueViolation\(sessionError\)\) {\s*continue\s*}/
  )
})

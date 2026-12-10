// Replays the whole migration history on PGlite (in-process Postgres) on top
// of the stand-in base schema. Run with `npm run test:db`.
import { describe, test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import {
  KNOWN_FAILURES,
  classifyFailures,
  describeFailures,
  listMigrations,
  openDb,
  replayMigrations,
} from './harness.mjs'

describe('migration replay', () => {
  let db
  let result

  before(async () => {
    db = await openDb()
    result = classifyFailures(await replayMigrations(db))
  })
  after(() => db?.close())

  test('every migration applies, apart from the known failures', () => {
    assert.equal(result.unexpected.length, 0, '\n' + describeFailures(result.unexpected))
  })

  test('each known failure still fails with its recorded error', () => {
    // If one of these starts applying, drop it from KNOWN_FAILURES in
    // harness.mjs so a later regression in that file is caught.
    assert.deepEqual(result.missingKnown.map((k) => k.file), [], 'known failure now applies; remove it from KNOWN_FAILURES')
    assert.equal(result.known.length, KNOWN_FAILURES.length)
  })

  test('the known-failure list only names files that exist', () => {
    const files = new Set(listMigrations())
    for (const { file } of KNOWN_FAILURES) assert.ok(files.has(file), `${file} is not in supabase/migrations`)
  })
})

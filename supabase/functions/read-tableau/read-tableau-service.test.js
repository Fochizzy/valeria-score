import assert from 'node:assert/strict'
import test from 'node:test'
import { UnusableOutputError } from '../_shared/tableau/read-photo.ts'
import { unreadablePhoto } from '../_shared/tableau/validate.ts'
import { errorResponse, MAX_PHOTO_BYTES, readConfig, readTableau } from './read-tableau-service.ts'

const SESSION = '00000000-0000-4000-8000-000000000001'
const base64 = (bytes) => Buffer.from(bytes).toString('base64')
const png = (width, height) => {
  const bytes = Buffer.alloc(33)
  bytes.write('\x89PNG\r\n\x1a\n', 'latin1')
  bytes.write('IHDR', 12)
  bytes.writeUInt32BE(width, 16)
  bytes.writeUInt32BE(height, 20)
  return bytes
}
const PHOTO = { base64: base64(png(1024, 768)), mediaType: 'image/jpeg' }
const READING = { ...unreadablePhoto(), problem: null }

function run(changes = {}, body = { sessionId: SESSION, photos: [PHOTO] }) {
  const calls = { claims: [], photos: [], logs: [] }
  const deps = {
    config: readConfig((name) => (name === 'ANTHROPIC_API_KEY' ? 'test-key' : undefined)),
    getUserId: async () => 'user',
    canAccessSession: async () => true,
    claim: async (args) => {
      calls.claims.push(args)
      return { allowed: true, reason: null, retryAfterSeconds: null }
    },
    readPhoto: async (photo) => {
      calls.photos.push(photo)
      return READING
    },
    log: (entry) => calls.logs.push(entry),
    ...changes,
  }
  return { calls, result: readTableau(async () => body, deps) }
}

const refuses = (code, changes, body) => assert.rejects(run(changes, body).result, { code })

test('reads photos for a player at the table, in order', async () => {
  const { calls, result } = run({}, { sessionId: SESSION, photos: [PHOTO, PHOTO] })
  assert.deepEqual(await result, { readings: [READING, READING] })
  assert.deepEqual(calls.claims, [{ userId: 'user', sessionId: SESSION, photos: 2 }])
  // The type comes from the bytes, not from the caller.
  assert.equal(calls.photos[0].mediaType, 'image/png')
  assert.equal(calls.photos[0].width, 1024)
  assert.ok(!JSON.stringify(calls.logs).includes(PHOTO.base64))
})

test('refuses callers without a sign-in, a seat, a key or a usage table', async () => {
  await refuses('not_signed_in', { getUserId: async () => null })
  await refuses('not_at_table', { canAccessSession: async () => false })
  await refuses('not_configured', { config: readConfig(() => undefined) })
  await refuses('not_configured', { claim: async () => null })
  const never = async () => assert.fail('no photo may be read')
  for (const reason of ['user', 'session', 'app']) {
    await refuses(`${reason}_limit`, {
      claim: async () => ({ allowed: false, reason, retryAfterSeconds: 10 }),
      readPhoto: never,
    })
  }
})

test('refuses bad bodies before a scan is claimed', async () => {
  const never = { claim: async () => assert.fail('no claim') }
  const photos = (...list) => ({ sessionId: SESSION, photos: list })
  await refuses('bad_request', never, null)
  await refuses('bad_request', never, { sessionId: '1; drop table', photos: [PHOTO] })
  await refuses('bad_request', never, photos())
  await refuses('too_many_photos', never, photos(PHOTO, PHOTO, PHOTO, PHOTO, PHOTO))
  await refuses('bad_photo', never, photos(null))
  await refuses('bad_photo', never, photos({ base64: '***' }))
  await refuses('bad_photo', never, photos({ base64: base64('<svg/>') }))
  await refuses('bad_photo', never, photos({ base64: base64(png(20, 20)) }))
  await refuses('photo_too_large', never, photos({ base64: base64(png(9000, 900)) }))
  await refuses('photo_too_large', never, photos({ base64: 'A'.repeat(MAX_PHOTO_BYTES * 1.4) }))
})

test('one failed photo asks for a retake; all failed is an error', async () => {
  let call = 0
  const second = { readPhoto: async () => (++call === 2 ? Promise.reject(new UnusableOutputError()) : READING) }
  const { readings } = await run(second, { sessionId: SESSION, photos: [PHOTO, PHOTO] }).result
  assert.equal(readings[0].problem, null)
  assert.match(readings[1].problem, /again/)
  const failing = (error) => ({ readPhoto: async () => Promise.reject(error) })
  await refuses('reader_failed', failing(new UnusableOutputError()))
  await refuses('not_configured', failing({ status: 401 }))
  await refuses('busy', failing({ status: 529 }))
  await refuses('busy', failing(new Error('socket')))
})

test('stops at the time limit', async () => {
  const config = { ...readConfig(() => 'x'), timeoutMs: 20 }
  await refuses('timeout', {
    config,
    readPhoto: (_photo, signal) =>
      new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(new Error('aborted')))),
  })
})

test('settings: safe defaults, bad values ignored', () => {
  const defaults = readConfig(() => undefined)
  assert.equal(defaults.apiKey, null)
  assert.equal(defaults.reader.model, 'claude-opus-5-6')
  assert.equal(defaults.reader.passes, 2)
  const odd = readConfig((name) => ({ READ_TABLEAU_PASSES: '9', READ_TABLEAU_EFFORT: 'huge', READ_TABLEAU_APP_LIMIT: '-1', ANTHROPIC_API_KEY: ' ' })[name])
  assert.deepEqual(odd, defaults)
  const set = readConfig((name) => ({ READ_TABLEAU_MODEL: 'm', READ_TABLEAU_PASSES: '1', READ_TABLEAU_APP_LIMIT: '0' })[name])
  assert.deepEqual([set.reader.model, set.reader.passes, set.limits.app], ['m', 1, 0])
})

test('unexpected errors do not leak details', () => {
  const { status, body } = errorResponse(new Error('secret host name'))
  assert.equal(status, 503)
  assert.equal(body.error.code, 'busy')
  assert.ok(!JSON.stringify(body).includes('secret'))
})

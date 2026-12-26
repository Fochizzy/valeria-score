import assert from 'node:assert/strict'
import test from 'node:test'

import {
  buildAppJoinUrl,
  buildJoinUrl,
  extractJoinCodeFromUrl,
  isCompleteJoinCode,
  normalizeJoinCode,
  normalizeWebOrigin,
  parseGuestEntryId,
} from './join-links.ts'

test('normalizeJoinCode strips noise and uppercases', () => {
  assert.equal(normalizeJoinCode(' ab-c 123 '), 'ABC123')
  assert.equal(normalizeJoinCode('abc123xyz'), 'ABC123')
  assert.equal(normalizeJoinCode(null), '')
  assert.equal(normalizeJoinCode(undefined), '')
})

test('isCompleteJoinCode requires exactly six characters', () => {
  assert.equal(isCompleteJoinCode('ABC123'), true)
  assert.equal(isCompleteJoinCode('abc123'), true)
  assert.equal(isCompleteJoinCode('ABC12'), false)
  assert.equal(isCompleteJoinCode(''), false)
  assert.equal(isCompleteJoinCode(null), false)
})

test('buildJoinUrl falls back to the app scheme link without a web origin', () => {
  assert.equal(buildJoinUrl('ABC123'), 'valeriascore://join/ABC123')
  assert.equal(buildJoinUrl('ab c123'), 'valeriascore://join/ABC123')
})

test('buildJoinUrl refuses incomplete codes', () => {
  assert.equal(buildJoinUrl('ABC12'), '')
  assert.equal(buildJoinUrl(''), '')
})

test('extractJoinCodeFromUrl reads scheme and path forms', () => {
  assert.equal(extractJoinCodeFromUrl('valeriascore://join/ABC123'), 'ABC123')
  assert.equal(extractJoinCodeFromUrl('valeriascore://join/abc123'), 'ABC123')
  assert.equal(extractJoinCodeFromUrl('/join/ABC123'), 'ABC123')
  assert.equal(extractJoinCodeFromUrl('valeriascore://join/ABC123?ref=qr'), 'ABC123')
})

test('extractJoinCodeFromUrl ignores unrelated urls', () => {
  assert.equal(extractJoinCodeFromUrl('valeriascore://score'), null)
  assert.equal(extractJoinCodeFromUrl('valeriascore://join/ABC12'), null)
  assert.equal(extractJoinCodeFromUrl('https://example.com'), null)
  assert.equal(extractJoinCodeFromUrl(null), null)
})

test('buildJoinUrl produces an https link once a web origin is set', () => {
  assert.equal(buildJoinUrl('ab c123', 'play.example.com'), 'https://play.example.com/join/ABC123')
  assert.equal(buildJoinUrl('ABC123', 'https://play.example.com/'), 'https://play.example.com/join/ABC123')
  assert.equal(buildJoinUrl('ABC12', 'play.example.com'), '')
})

test('normalizeWebOrigin keeps only a usable origin', () => {
  assert.equal(normalizeWebOrigin(' HTTPS://Play.Example.com/some/path '), 'https://play.example.com')
  assert.equal(normalizeWebOrigin('http://localhost:8081'), 'http://localhost:8081')
  assert.equal(normalizeWebOrigin('http://play.example.com'), '')
  assert.equal(normalizeWebOrigin('ftp://play.example.com'), '')
  assert.equal(normalizeWebOrigin('user@evil.com'), '')
  assert.equal(normalizeWebOrigin(undefined), '')
})

test('extractJoinCodeFromUrl accepts our https links and refuses other sites', () => {
  const origin = 'play.example.com'
  assert.equal(extractJoinCodeFromUrl('https://play.example.com/join/abc123', origin), 'ABC123')
  assert.equal(extractJoinCodeFromUrl('https://PLAY.example.com/join/ABC123?ref=qr', origin), 'ABC123')
  assert.equal(extractJoinCodeFromUrl('valeriascore://join/ABC123', origin), 'ABC123')

  for (const url of [
    'https://evil.com/join/ABC123',
    'https://play.example.com.evil.com/join/ABC123',
    'https://play.example.com@evil.com/join/ABC123',
    'https://evil.com/https://play.example.com/join/ABC123',
    'http://play.example.com/join/ABC123',
    'https://play.example.com/other/join/ABC123',
    '//evil.com/join/ABC123',
  ]) {
    assert.equal(extractJoinCodeFromUrl(url, origin), null, url)
  }

  assert.equal(extractJoinCodeFromUrl('https://play.example.com/join/ABC123', ''), null)
})

test('buildAppJoinUrl always opens the installed app', () => {
  assert.equal(buildAppJoinUrl('ab c123'), 'valeriascore://join/ABC123')
  assert.equal(buildAppJoinUrl('ABC12'), '')
})

test('a guest link names the guest seat, and only a real id counts', () => {
  const id = '0f8fad5b-d9cb-469f-a165-70867728950e'
  assert.equal(buildJoinUrl('ABC123', 'play.example.com', id), `https://play.example.com/join/ABC123?guest=${id}`)
  assert.equal(buildJoinUrl('ABC123', '', id), `valeriascore://join/ABC123?guest=${id}`)
  assert.equal(buildJoinUrl('ABC123', '', 'nope'), 'valeriascore://join/ABC123')
  assert.equal(extractJoinCodeFromUrl(buildJoinUrl('ABC123', '', id)), 'ABC123')
  assert.equal(parseGuestEntryId(id.toUpperCase()), id)
  for (const bad of [undefined, null, '', '1', `${id}x`, [id]]) assert.equal(parseGuestEntryId(bad), null)
})

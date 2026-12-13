import assert from 'node:assert/strict'
import test from 'node:test'

import { downloadTextFileInBrowser } from './browser-download.ts'

function createFakeEnvironment() {
  const events = []
  const scheduled = []
  const link = {
    style: {},
    click: () => events.push(['click', link.href, link.download]),
    remove: () => events.push(['remove']),
  }

  return {
    events,
    scheduled,
    link,
    environment: {
      document: {
        createElement: (tag) => {
          events.push(['create', tag])
          return link
        },
        body: {
          appendChild: () => events.push(['append']),
        },
      },
      url: {
        createObjectURL: (blob) => {
          events.push(['createObjectURL', blob.type])
          return 'blob:fake-url'
        },
        revokeObjectURL: (url) => events.push(['revoke', url]),
      },
      schedule: (callback, delayMs) => scheduled.push({ callback, delayMs }),
    },
  }
}

test('downloadTextFileInBrowser clicks a hidden download link for the file', () => {
  const fake = createFakeEnvironment()

  downloadTextFileInBrowser('history.csv', 'a,b\n1,2\n', 'text/csv', fake.environment)

  assert.deepEqual(fake.events, [
    ['createObjectURL', 'text/csv;charset=utf-8'],
    ['create', 'a'],
    ['append'],
    ['click', 'blob:fake-url', 'history.csv'],
    ['remove'],
  ])
  assert.equal(fake.link.style.display, 'none')
})

test('downloadTextFileInBrowser revokes the blob URL only after a delay', () => {
  const fake = createFakeEnvironment()

  downloadTextFileInBrowser('history.csv', 'x', 'text/csv', fake.environment)

  assert.equal(fake.scheduled.length, 1)
  assert.ok(fake.scheduled[0].delayMs >= 10_000)
  assert.ok(!fake.events.some(([name]) => name === 'revoke'))

  fake.scheduled[0].callback()

  assert.deepEqual(fake.events.at(-1), ['revoke', 'blob:fake-url'])
})

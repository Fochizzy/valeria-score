import assert from 'node:assert/strict'
import test from 'node:test'

import { buildAnalyticsRouteToggleSegments } from './analytics-route-toggle.ts'
import { tabRows } from './tab-rows.ts'

test('every stats page keeps the same two rows in reading order', () => {
  for (const page of ['players', 'dukes', 'trends', 'solo']) {
    const rows = tabRows(buildAnalyticsRouteToggleSegments(page))
    assert.deepEqual(rows.map((row) => row.map((tab) => tab.label)), [
      ['Players', 'Dukes'],
      ['Trends', 'Solo'],
    ])
  }
})

test('two guest tabs stay together on one row', () => {
  assert.deepEqual(tabRows(['find', 'create']), [['find', 'create']])
})

test('short final rows keep every tab without mutating the input', () => {
  assert.deepEqual(tabRows(Object.freeze([1, 2, 3])), [[1, 2], [3]])
  assert.deepEqual(tabRows([]), [])
})

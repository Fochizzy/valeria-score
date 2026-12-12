import assert from 'node:assert/strict'
import test from 'node:test'

import { classifyVolatility } from './duke-volatility.ts'

test('classifyVolatility uses coefficient of variation thresholds', () => {
  assert.equal(classifyVolatility(5, 100), 'Steady')   // cv 0.05
  assert.equal(classifyVolatility(30, 100), 'Moderate') // cv 0.3
  assert.equal(classifyVolatility(50, 100), 'Swingy')  // cv 0.5
  assert.equal(classifyVolatility(10, 0), 'Steady')   // mean 0 → Steady
})

import assert from 'node:assert/strict'
import test from 'node:test'

import {
  getScoreSectionAccent,
  groupVisibleScoreStats,
} from './score-section-state.ts'

test('getScoreSectionAccent returns the existing section colors', () => {
  assert.deepEqual(getScoreSectionAccent('Resources'), {
    borderColor: '#6D5AE6',
    pillBg: 'rgba(109, 90, 230, 0.16)',
    glow: '#8B5CF6',
  })

  assert.deepEqual(getScoreSectionAccent('Points'), {
    borderColor: '#C084FC',
    pillBg: 'rgba(192, 132, 252, 0.14)',
    glow: '#C084FC',
  })
})

test('groupVisibleScoreStats preserves the current section grouping', () => {
  const grouped = groupVisibleScoreStats([
    { key: 'gold', section: 'resources' },
    { key: 'vp', section: 'points' },
    { key: 'hammer', section: 'equipment' },
    { key: 'citizenCount', section: 'counts' },
  ])

  assert.deepEqual(grouped.resources.map((item) => item.key), ['gold'])
  assert.deepEqual(grouped.points.map((item) => item.key), ['vp'])
  assert.deepEqual(grouped.equipment.map((item) => item.key), ['hammer'])
  assert.deepEqual(grouped.counts.map((item) => item.key), ['citizenCount'])
})

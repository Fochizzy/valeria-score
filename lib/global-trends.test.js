import assert from 'node:assert/strict'
import test from 'node:test'

import { buildTierList } from './global-trends.ts'

test('tier list buckets by win_percentage with sample threshold', () => {
  const rows = [
    { duke_slug: 's', games_played: 10, win_percentage: 60, avg_score: 80 },
    { duke_slug: 'a', games_played: 10, win_percentage: 40, avg_score: 70 },
    { duke_slug: 'b', games_played: 10, win_percentage: 25, avg_score: 50 },
    { duke_slug: 'c', games_played: 10, win_percentage: 10, avg_score: 30 },
    { duke_slug: 'tiny', games_played: 1, win_percentage: 100, avg_score: 200 },
  ]

  const tiers = buildTierList(rows, { minGames: 5 })
  const bySlug = Object.fromEntries(tiers.map((t) => [t.duke_slug, t.tier]))
  assert.equal(bySlug.s, 'S')
  assert.equal(bySlug.a, 'A')
  assert.equal(bySlug.b, 'B')
  assert.equal(bySlug.c, 'C')
  assert.equal(bySlug.tiny, 'Unranked')
})

test('tier list sorts S first then by win % desc', () => {
  const rows = [
    { duke_slug: 'late_s', games_played: 10, win_percentage: 51, avg_score: 70 },
    { duke_slug: 'top_s', games_played: 10, win_percentage: 80, avg_score: 70 },
  ]
  const tiers = buildTierList(rows)
  assert.deepEqual(tiers.map((t) => t.duke_slug), ['top_s', 'late_s'])
})

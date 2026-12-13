import assert from 'node:assert/strict'
import test from 'node:test'

import {
  buildBoundManageAccountMenuActions,
  buildManageAccountMenuActions,
  isCurrentManageAccountRoute,
  manageAccountAlertCopy,
} from './manage-account-menu.ts'

test('manageAccountAlertCopy uses the Go to title', () => {
  assert.equal(manageAccountAlertCopy.title, 'Go to')
})

const navIds = ['newSession', 'playerStatistics', 'dukeStatistics', 'soloStatistics', 'globalTrends']

test('default menu groups Play, then Stats, then Account with Logout last', () => {
  const actions = buildManageAccountMenuActions()
  assert.deepEqual(
    actions.map((a) => [a.section, a.text]),
    [
      ['play', 'Game Hub'],
      ['stats', 'Player Stats'],
      ['stats', 'Duke Stats'],
      ['stats', 'Solo Stats'],
      ['stats', 'Global Trends'],
      ['account', 'Game History & Guests'],
      ['account', 'Logout'],
    ]
  )
  assert.equal(actions.at(-1).style, 'destructive')
})

test('every navigation action carries its destination route', () => {
  const routes = Object.fromEntries(buildManageAccountMenuActions().map((a) => [a.id, a.route]))
  assert.deepEqual(routes, {
    newSession: '/create-session',
    playerStatistics: '/player-stats',
    dukeStatistics: '/duke-stats',
    soloStatistics: '/solo-stats',
    globalTrends: '/global-trends',
    manageData: '/manage-data',
    logout: undefined,
  })
})

test('includeDeleteSession adds a This Table section before Account', () => {
  const ids = buildManageAccountMenuActions({ includeDeleteSession: true }).map((a) => a.id)
  assert.deepEqual(ids, [...navIds, 'deleteSession', 'manageData', 'logout'])
})

test('buildBoundManageAccountMenuActions includes every navigation action plus logout when all handlers are wired', () => {
  const noop = () => {}
  const actions = buildBoundManageAccountMenuActions({
    onManageData: noop,
    onNewSession: noop,
    onLogout: noop,
    onDukeStatistics: noop,
    onPlayerStatistics: noop,
    onGlobalTrends: noop,
    onSoloStatistics: noop,
  })
  assert.deepEqual(actions.map((a) => a.id), [...navIds, 'manageData', 'logout'])
  assert.ok(actions.every((a) => typeof a.onPress === 'function'))
})

test('stats actions without a handler stay in the menu and fall back to their route', () => {
  const noop = () => {}
  const actions = buildBoundManageAccountMenuActions({
    onManageData: noop,
    onNewSession: noop,
    onLogout: noop,
  })
  assert.deepEqual(actions.map((a) => a.id), [...navIds, 'manageData', 'logout'])
  const duke = actions.find((a) => a.id === 'dukeStatistics')
  assert.equal(duke.onPress, undefined)
  assert.equal(duke.route, '/duke-stats')
})

test('isCurrentManageAccountRoute matches the page the user is on', () => {
  assert.equal(isCurrentManageAccountRoute('/duke-stats', '/duke-stats'), true)
  assert.equal(isCurrentManageAccountRoute('/duke-stats/x', '/duke-stats'), true)
  assert.equal(isCurrentManageAccountRoute('/player-stats', '/duke-stats'), false)
  assert.equal(isCurrentManageAccountRoute('/score', undefined), false)
})

test('deleteSession is omitted when its handler is undefined even if includeDeleteSession is true', () => {
  const noop = () => {}
  const actions = buildBoundManageAccountMenuActions(
    { onManageData: noop, onNewSession: noop, onLogout: noop },
    { includeDeleteSession: true }
  )
  assert.equal(actions.some((a) => a.id === 'deleteSession'), false)
})

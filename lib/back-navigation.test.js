import assert from 'node:assert/strict'
import test from 'node:test'

// Installed with @react-navigation/native (its core depends on it).
import { StackActions, StackRouter } from '@react-navigation/routers'

import {
  leaveGameForGameHub,
  resolveHardwareBackIntent,
  resolveSafeBackIntent,
  resolveVictoryBackIntent,
} from './back-navigation.ts'
import {
  getTrackedPreviousRoute,
  noteTrackedRouteVisit,
  resetTrackedRouteHistory,
} from './route-history.ts'

test('resolveSafeBackIntent keeps native back behavior when a navigator can go back', () => {
  assert.deepEqual(resolveSafeBackIntent({ canGoBack: true }), {
    type: 'back',
  })
})

test('resolveSafeBackIntent falls back to create-session when there is no history', () => {
  assert.deepEqual(resolveSafeBackIntent({ canGoBack: false }), {
    type: 'replace',
    href: '/create-session',
    source: 'fallback',
  })
})

test('resolveSafeBackIntent accepts an explicit fallback route', () => {
  assert.deepEqual(
    resolveSafeBackIntent({
      canGoBack: false,
      fallbackHref: '/compare',
    }),
    {
      type: 'replace',
      href: '/compare',
      source: 'fallback',
    }
  )
})

test('resolveSafeBackIntent prefers the tracked previous route when native back is unavailable', () => {
  assert.deepEqual(
    resolveSafeBackIntent({
      canGoBack: false,
      previousHref: '/duke-select?sessionId=1',
      fallbackHref: '/create-session',
    }),
    {
      type: 'replace',
      href: '/duke-select?sessionId=1',
      source: 'history',
    }
  )
})

test('resolveHardwareBackIntent leaves Victory for the Game Hub when it replaced its own game', () => {
  for (const canGoBack of [false, true]) {
    assert.deepEqual(
      resolveHardwareBackIntent({
        pathname: '/victory',
        canGoBack,
        previousHref: '/score?sessionId=s1',
      }),
      { type: 'leave-game' }
    )
  }
})

test('Victory opened from a notification goes back to the screen underneath', () => {
  // The player was scoring another game when the push arrived: Back must not
  // throw that score sheet away.
  assert.deepEqual(
    resolveHardwareBackIntent({
      pathname: '/victory',
      canGoBack: true,
      previousHref: '/score?sessionId=other-game',
      victoryOpenedFrom: 'notification',
    }),
    { type: 'back' }
  )
  assert.deepEqual(resolveVictoryBackIntent({ openedFrom: 'notification', canGoBack: true }), { type: 'back' })

  // The notification started the app: nothing underneath, so the hub.
  assert.deepEqual(
    resolveHardwareBackIntent({
      pathname: '/victory',
      canGoBack: false,
      previousHref: null,
      victoryOpenedFrom: 'notification',
    }),
    { type: 'leave-game' }
  )

  // Any other value is the in-game route.
  for (const openedFrom of [null, undefined, '', 'score']) {
    assert.deepEqual(resolveVictoryBackIntent({ openedFrom, canGoBack: true }), { type: 'leave-game' })
  }

  // The param only matters on Victory.
  assert.deepEqual(
    resolveHardwareBackIntent({ pathname: '/compare', canGoBack: false, previousHref: '/profile', victoryOpenedFrom: 'notification' }),
    { type: 'replace', href: '/profile' }
  )
})

test('resolveHardwareBackIntent keeps the usual back rules elsewhere', () => {
  assert.deepEqual(
    resolveHardwareBackIntent({ pathname: '/compare', canGoBack: true, previousHref: '/profile' }),
    { type: 'back' }
  )
  assert.deepEqual(
    resolveHardwareBackIntent({ pathname: '/profile', canGoBack: false, previousHref: '/compare' }),
    { type: 'replace', href: '/compare' }
  )
  assert.deepEqual(
    resolveHardwareBackIntent({ pathname: '/create-session', canGoBack: false, previousHref: null }),
    { type: 'exit-app' }
  )
  assert.deepEqual(
    resolveHardwareBackIntent({ pathname: '/', canGoBack: false, previousHref: '/login' }),
    { type: 'exit-app' }
  )
})

test('leaveGameForGameHub restarts history, pops to the root, then lands on the hub', () => {
  for (const canDismiss of [true, false]) {
    const calls = []

    leaveGameForGameHub({
      resetHistory: (href) => calls.push(['reset', href]),
      canDismiss: () => canDismiss,
      dismissAll: () => calls.push(['dismissAll']),
      dismissTo: (href) => calls.push(['dismissTo', href]),
    })

    assert.deepEqual(calls, [
      ['reset', '/create-session'],
      // A lone screen has nothing to pop (and POP_TO_TOP would go unhandled).
      ...(canDismiss ? [['dismissAll']] : []),
      ['dismissTo', '/create-session'],
    ])
  }
})

// Drive leaveGameForGameHub against React Navigation's real stack router (the
// one expo-router's Stack uses), the way expo-router's dismissAll and
// dismissTo dispatch: POP_TO_TOP, then POP_TO with no source route.
function leaveGameFromStack(routeNames) {
  const allRoutes = ['index', 'create-session', 'duke-select', 'score', 'compare', 'victory']
  const options = { routeNames: allRoutes, routeParamList: {}, routeGetIdList: {} }
  const router = StackRouter({})
  let state = {
    stale: false,
    type: 'stack',
    key: 'root-stack',
    index: routeNames.length - 1,
    routeNames: allRoutes,
    routes: routeNames.map((name, index) => ({ key: `${name}-${index}`, name })),
    preloadedRoutes: [],
  }

  leaveGameForGameHub({
    resetHistory: () => {},
    canDismiss: () => state.routes.length > 1,
    dismissAll: () => {
      state = router.getStateForAction(state, StackActions.popToTop(), options)
    },
    dismissTo: (href) => {
      state = router.getStateForAction(
        state,
        { type: 'POP_TO', target: 'root-stack', payload: { name: href.slice(1), params: {} } },
        options
      )
    },
  })

  return state.routes
}

test('leaving a game leaves only the hub in the stack, whatever was under Victory', () => {
  // A host's game: creating it replaced the hub, so the score sheet is the root.
  assert.deepEqual(leaveGameFromStack(['score', 'victory']).map((r) => r.name), ['create-session'])
  // Deleted from Compare on top of that score sheet.
  assert.deepEqual(leaveGameFromStack(['score', 'compare']).map((r) => r.name), ['create-session'])
  // Signed in from the landing page, which stays under the hub.
  assert.deepEqual(
    leaveGameFromStack(['index', 'create-session', 'victory']).map((r) => r.name),
    ['create-session']
  )
  // Victory alone (every step replaced the last).
  assert.deepEqual(leaveGameFromStack(['victory']).map((r) => r.name), ['create-session'])
})

test('leaving a game keeps a hub that is already at the root instead of remounting it', () => {
  // Same route key: the hub is focused again, not mounted afresh.
  assert.deepEqual(
    leaveGameFromStack(['create-session', 'score', 'victory']).map((r) => r.key),
    ['create-session-0']
  )
})

const FINISHED_GAME_VISITS = [
  '/create-session',
  '/duke-select?joinCode=ABCD&sessionId=s1',
  '/score?joinCode=ABCD&selectedSlug=sir-gustavo&sessionId=s1',
  '/victory?joinCode=ABCD&sessionId=s1',
]

test('without a reset, Back from the hub after Victory leads back to Victory', () => {
  resetTrackedRouteHistory()
  FINISHED_GAME_VISITS.forEach((href) => noteTrackedRouteVisit(href))
  noteTrackedRouteVisit('/create-session') // the old router.replace to the hub

  assert.deepEqual(
    resolveHardwareBackIntent({
      pathname: '/create-session',
      canGoBack: false,
      previousHref: getTrackedPreviousRoute(),
    }),
    { type: 'replace', href: '/victory?joinCode=ABCD&sessionId=s1' }
  )
})

test('leaving a finished game leaves no way back into it from the hub', () => {
  resetTrackedRouteHistory()
  FINISHED_GAME_VISITS.forEach((href) => noteTrackedRouteVisit(href))

  const dismissedTo = []
  leaveGameForGameHub({
    resetHistory: (href) => {
      resetTrackedRouteHistory(href)
    },
    canDismiss: () => false,
    dismissAll: () => {},
    dismissTo: (href) => dismissedTo.push(href),
  })
  noteTrackedRouteVisit('/create-session') // the hub's arrival, as the root layout records it

  assert.deepEqual(dismissedTo, ['/create-session'])
  assert.equal(getTrackedPreviousRoute(), null)
  assert.deepEqual(
    resolveHardwareBackIntent({
      pathname: '/create-session',
      canGoBack: false,
      previousHref: getTrackedPreviousRoute(),
    }),
    { type: 'exit-app' }
  )

  // History builds up normally again from the hub.
  noteTrackedRouteVisit('/profile')
  assert.equal(getTrackedPreviousRoute(), '/create-session')
})

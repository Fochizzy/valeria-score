import type { Href } from 'expo-router'

export const GAME_HUB_HREF = '/create-session' as const satisfies Href

export const DEFAULT_BACK_FALLBACK_HREF = GAME_HUB_HREF

export type SafeBackIntent =
  | { type: 'back' }
  | {
      type: 'replace'
      href: Href
      source: 'history' | 'fallback'
    }

type ResolveSafeBackIntentInput = {
  canGoBack: boolean
  previousHref?: Href | null
  fallbackHref?: Href
}

type PerformSafeBackNavigationInput = ResolveSafeBackIntentInput & {
  back: () => void
  replace: (href: Href) => void
  markBackNavigation?: () => void
}

export function resolveSafeBackIntent({
  canGoBack,
  previousHref,
  fallbackHref = DEFAULT_BACK_FALLBACK_HREF,
}: ResolveSafeBackIntentInput): SafeBackIntent {
  if (canGoBack) {
    return { type: 'back' }
  }

  if (previousHref) {
    return {
      type: 'replace',
      href: previousHref,
      source: 'history',
    }
  }

  return {
    type: 'replace',
    href: fallbackHref,
    source: 'fallback',
  }
}

export function performSafeBackNavigation({
  canGoBack,
  previousHref,
  fallbackHref,
  back,
  replace,
  markBackNavigation,
}: PerformSafeBackNavigationInput) {
  const intent = resolveSafeBackIntent({
    canGoBack,
    previousHref,
    fallbackHref,
  })

  if (intent.type === 'back') {
    markBackNavigation?.()
    back()
    return intent
  }

  if (intent.source === 'history') {
    markBackNavigation?.()
  }

  replace(intent.href)
  return intent
}

export type HardwareBackIntent =
  | { type: 'leave-game' }
  | { type: 'back' }
  | { type: 'replace'; href: Href }
  | { type: 'exit-app' }

export type VictoryBackIntent = { type: 'leave-game' } | { type: 'back' }

/**
 * Where Back goes from Victory: its Back link, Android's back button, and
 * (when it is allowed) the iOS swipe.
 *
 * Reached from its own game, Victory replaced the score sheet or Compare, and
 * Back leaves the game for the Game Hub. Plain back history would lead into
 * the finished game's screens, which send it straight back here: an endless
 * loop.
 *
 * Opened from a "game finished" notification, Victory sits on top of whatever
 * the player was doing, perhaps scoring another game. Back returns there
 * rather than throwing that screen away. With nothing underneath (the
 * notification started the app), it goes to the hub.
 */
export function resolveVictoryBackIntent({
  openedFrom,
  canGoBack,
}: {
  openedFrom?: string | null
  canGoBack: boolean
}): VictoryBackIntent {
  if (openedFrom === 'notification' && canGoBack) {
    return { type: 'back' }
  }

  return { type: 'leave-game' }
}

type ResolveHardwareBackIntentInput = {
  pathname: string
  canGoBack: boolean
  previousHref?: Href | null
  // Victory's openedFrom route param, read only on Victory.
  victoryOpenedFrom?: string | null
}

/**
 * What Android's back button does on a screen. Victory follows
 * resolveVictoryBackIntent, like the screen's own Back link.
 */
export function resolveHardwareBackIntent({
  pathname,
  canGoBack,
  previousHref,
  victoryOpenedFrom,
}: ResolveHardwareBackIntentInput): HardwareBackIntent {
  if (pathname === '/victory') {
    return resolveVictoryBackIntent({ openedFrom: victoryOpenedFrom, canGoBack })
  }

  if (canGoBack) {
    return { type: 'back' }
  }

  if (pathname === '/' || !previousHref) {
    return { type: 'exit-app' }
  }

  return { type: 'replace', href: previousHref }
}

type LeaveGameForGameHubInput = {
  resetHistory: (href: Href) => void
  canDismiss: () => boolean
  dismissAll: () => void
  dismissTo: (href: Href) => void
}

/**
 * Leave a game that is over (finished, ended or deleted) for the Game Hub,
 * with nothing behind the hub.
 *
 * Both back histories must forget the game, because its screens bounce
 * straight back: a finished game to Victory, an ended one to a "Session has
 * ended" alert.
 * - Tracked history (Android's fallback when the stack cannot go back):
 *   restart it at the hub.
 * - The native stack: a host's game usually sits on its own score sheet,
 *   [score, victory], with no hub below, because creating a game replaces the
 *   hub. dismissTo alone would replace only the top screen and leave the score
 *   sheet under the hub. So pop to the root first, then dismissTo, which keeps
 *   a hub already at the root and replaces any other root.
 */
export function leaveGameForGameHub({
  resetHistory,
  canDismiss,
  dismissAll,
  dismissTo,
}: LeaveGameForGameHubInput) {
  resetHistory(GAME_HUB_HREF)

  if (canDismiss()) {
    dismissAll()
  }

  dismissTo(GAME_HUB_HREF)
}

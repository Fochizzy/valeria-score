import * as Notifications from 'expo-notifications'

import { extractVictoryRouteFromNotification } from './notifications'

type OpenedGame = { sessionId: string; joinCode: string }

/**
 * Calls `onOpen` with the finished game of each notification the player
 * taps, including the one that started the app. Returns an unsubscribe.
 */
export function subscribeToNotificationOpens(onOpen: (game: OpenedGame) => void) {
  function handle(response: Notifications.NotificationResponse) {
    const game = extractVictoryRouteFromNotification(response.notification.request.content.data)
    if (game) onOpen(game)
  }

  const subscription = Notifications.addNotificationResponseReceivedListener(handle)

  // Cold start via notification tap: wait a beat so the auth bootstrap's
  // initial redirect settles before we route to the recap on top of it.
  const coldStartTimer = setTimeout(() => {
    Notifications.getLastNotificationResponseAsync().then((response) => {
      if (response) handle(response)
    })
  }, 1200)

  return () => {
    subscription.remove()
    clearTimeout(coldStartTimer)
  }
}

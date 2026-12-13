import { router } from 'expo-router'
import { leaveGameForGameHub } from './back-navigation'
import { resetTrackedRouteHistory } from './route-history'

/** See leaveGameForGameHub: leave a finished or ended game for the hub. */
export function leaveGameToHub() {
  leaveGameForGameHub({
    resetHistory: (href) => {
      resetTrackedRouteHistory(href)
    },
    canDismiss: () => router.canDismiss(),
    dismissAll: () => router.dismissAll(),
    dismissTo: (href) => router.dismissTo(href),
  })
}

// Web version of notifications.ts. The browser app sends and shows no push
// notifications, so expo-notifications stays out of its bundle.
import { supabase } from './supabase'

export const pushNotificationsSupported = false

export function configureNotificationHandling() {}

export async function registerPushTokenForCurrentUser(): Promise<void> {}

/** See notifications.ts: the other players may be on the installed app. */
export async function notifyGameFinished(sessionId: string): Promise<void> {
  try {
    await supabase.functions.invoke('notify-game-finished', {
      body: { sessionId },
    })
  } catch (error) {
    console.log('Game finished push skipped:', error)
  }
}

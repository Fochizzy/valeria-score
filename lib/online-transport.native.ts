import { fetch as expoFetch } from 'expo/fetch'
import { Platform } from 'react-native'
import { PLAY_URL, type Transport } from './online-results'

// Only the matching Score project can share its signed-in session with Play.
const project = process.env.EXPO_PUBLIC_SUPABASE_URL?.replace(/\/$/, '')
const enabled = (Platform.OS === 'ios' || Platform.OS === 'android') &&
  project === 'https://zyoqrknojxoqwqftsrab.supabase.co'

// Expo's native fetch disables redirects and cookies in the underlying
// request. Rebuild the headers so unrelated app data cannot cross origins.
const read: Transport = async (url, options) => {
  const { signal } = options
  const authorization = new Headers(options.headers).get('authorization')
  if (url !== PLAY_URL || options.method !== 'GET' || options.body != null ||
      options.credentials !== 'omit' || options.redirect !== 'error' ||
      !signal || signal.aborted || !authorization || !/^Bearer [a-zA-Z0-9._-]+$/.test(authorization)) {
    throw new Error('Invalid Play results request.')
  }
  return expoFetch(PLAY_URL, {
    method: 'GET', credentials: 'omit', redirect: 'error', signal,
    // Native Expo fetch has no Request.cache or browser referrer handling.
    headers: { Accept: 'application/json', Authorization: authorization, 'Cache-Control': 'no-store' },
  })
}

export const onlineTransport: Transport | undefined = enabled ? read : undefined

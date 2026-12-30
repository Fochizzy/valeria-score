import { useEffect } from 'react'
import { Stack, useGlobalSearchParams, usePathname, useRouter } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { BackHandler, Platform, StyleSheet, View } from 'react-native'
import * as Linking from 'expo-linking'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import ActiveSessionVictoryWatcher from '../components/ActiveSessionVictoryWatcher'
import BottomNav from '../components/BottomNav'
import OfflineBanner from '../components/OfflineBanner'
import PageTitle from '../components/PageTitle'
import ThemedAlertHost from '../components/ThemedAlertHost'
import { theme } from '../constants/theme'
import { extractSessionTokensFromUrl } from '../lib/auth-link-session'
import { initMonitoring, setMonitoringUser, wrapRootComponent } from '../lib/monitoring'
import {
  configureNotificationHandling,
  registerPushTokenForCurrentUser,
} from '../lib/notifications'
import { subscribeToNotificationOpens } from '../lib/notification-responses'
import { takePendingJoinCode } from '../lib/no-account'
import { supabase } from '../lib/supabase'
import { OnlineProvider } from '../components/OnlineResults'
import { onlineTransport } from '../lib/online-transport'
import { buildVictoryRoute } from '../lib/victory-route'
import { resolveHardwareBackIntent } from '../lib/back-navigation'
import { leaveGameToHub } from '../lib/leave-game'
import {
  buildTrackedRouteHref,
  getTrackedPreviousRoute,
  markTrackedBackNavigation,
  noteTrackedRouteVisit,
} from '../lib/route-history'
import { shouldShowBottomNav } from '../lib/top-nav-visibility'
import { resolveProfileDashboard } from '../lib/profile-dashboard-data'

async function loadOnlineManualHistory() {
  const { data, error } = await supabase.rpc('get_profile_dashboard')
  if (error || !data || !Array.isArray(data.history)) throw new Error('History unavailable')
  const { summary, history } = resolveProfileDashboard(data)
  return { summary, history }
}

const manageAccountSwipeBackScreenOptions = Object.freeze({
  gestureEnabled: true,
  fullScreenGestureEnabled: true,
  animationMatchesGesture: true,
})

// Initialize crash reporting before the first render. No-op without a DSN.
initMonitoring()

configureNotificationHandling()

function Layout() {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useGlobalSearchParams() as Record<
    string,
    string | string[] | undefined
  >
  // The join screen stands alone: no menu yet, and an older game left active
  // on this device must not pull the player to its results mid-join.
  const isJoiningByLink = pathname.startsWith('/join/')
  const showBottomNav = !isJoiningByLink && shouldShowBottomNav(pathname)
  const trackedRouteHref = buildTrackedRouteHref(pathname, searchParams)

  // Handle deep links from Supabase email confirmation / password reset.
  // When the user taps the link in their email, Supabase verifies the token
  // then redirects to valeriascore://...#access_token=...&refresh_token=...
  // We extract those fragments and set the session in supabase-js.
  useEffect(() => {
    function hydrateSessionFromUrl(url: string) {
      const tokens = extractSessionTokensFromUrl(url)
      if (!tokens) return

      supabase.auth.setSession({
        access_token: tokens.accessToken,
        refresh_token: tokens.refreshToken,
      })
    }

    // Check if the app was opened via a deep link (cold start)
    Linking.getInitialURL().then((url) => {
      if (url) hydrateSessionFromUrl(url)
    })

    // Listen for deep links while the app is already open (warm start)
    const subscription = Linking.addEventListener('url', (event) => {
      hydrateSessionFromUrl(event.url)
    })

    return () => subscription.remove()
  }, [])

  // Attach the signed-in user id to crash reports so multiplayer issues can
  // be traced to a session participant, and bind this device's push token to
  // the account whenever a session is established.
  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setMonitoringUser(session?.user?.id ?? null)

      if (session?.user) {
        void registerPushTokenForCurrentUser()
      }
    })

    return () => subscription.unsubscribe()
  }, [])

  // Tapping a "game finished" push lands the player on that game's recap.
  useEffect(
    () =>
      subscribeToNotificationOpens(({ sessionId, joinCode }) => {
        router.push(buildVictoryRoute(sessionId, joinCode, 'notification') as never)
      }),
    [router]
  )

  // A player who scanned a table code and chose to sign in first ends up at
  // the Game Hub. Take them on to that table.
  useEffect(() => {
    if (pathname !== '/create-session') return

    const joinCode = takePendingJoinCode()
    if (joinCode) router.replace({ pathname: '/join/[code]', params: { code: joinCode } })
  }, [pathname, router])

  useEffect(() => {
    noteTrackedRouteVisit(trackedRouteHref)
  }, [trackedRouteHref])

  useEffect(() => {
    if (Platform.OS !== 'android') return

    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        const intent = resolveHardwareBackIntent({
          pathname,
          canGoBack: router.canGoBack(),
          previousHref: getTrackedPreviousRoute(),
          victoryOpenedFrom:
            typeof searchParams.openedFrom === 'string' ? searchParams.openedFrom : null,
        })

        switch (intent.type) {
          case 'leave-game':
            leaveGameToHub()
            return true
          case 'back':
            markTrackedBackNavigation()
            router.back()
            return true
          case 'replace':
            markTrackedBackNavigation()
            router.replace(intent.href)
            return true
          case 'exit-app':
            return false
        }
      }
    )

    return () => subscription.remove()
  }, [pathname, router, searchParams.openedFrom])

  return (
    <SafeAreaProvider>
      <OnlineProvider auth={supabase.auth} transport={onlineTransport} loadManual={loadOnlineManualHistory}>
      <SafeAreaView style={styles.safe}>
        <StatusBar style="light" />
        <PageTitle title={isJoiningByLink ? 'Join the table - Valeria Score' : 'Valeria Score'} />

        <View style={styles.container}>
          {isJoiningByLink ? null : <OfflineBanner />}
          {isJoiningByLink ? null : <ActiveSessionVictoryWatcher />}

          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: {
                backgroundColor: theme.colors.background,
              },
              animation: 'slide_from_right',
            }}
          >
            <Stack.Screen name="index" />
            <Stack.Screen name="login" />
            <Stack.Screen name="reset-password" />
            <Stack.Screen name="create-user" />
            <Stack.Screen name="auth-callback" />
            <Stack.Screen name="choose-player-id" />
            <Stack.Screen name="create-session" />
            <Stack.Screen name="join-game" />
            <Stack.Screen name="join/[code]" />
            <Stack.Screen name="duke-select" />
            <Stack.Screen name="score" />
            <Stack.Screen name="scan" />
            <Stack.Screen name="compare" />
            {/* No swipe back: behind Victory is the finished game's score
                sheet or Compare, which bounce straight back. Its Back link and
                Game Hub buttons leave the game properly (leaveGameToHub).
                Victory turns the swipe on when a notification opened it on
                top of another screen (resolveVictoryBackIntent). */}
            <Stack.Screen name="victory" options={{ gestureEnabled: false }} />
            <Stack.Screen name="profile" options={manageAccountSwipeBackScreenOptions} />
            <Stack.Screen name="guest-player" />
            <Stack.Screen name="player-stats" />
            <Stack.Screen name="duke-stats" />
            <Stack.Screen name="global-trends" />
            <Stack.Screen name="solo-stats" />
            <Stack.Screen name="manage-data" options={manageAccountSwipeBackScreenOptions} />
          </Stack>

          {showBottomNav ? <BottomNav /> : null}
        </View>

        <ThemedAlertHost />
      </SafeAreaView>
      </OnlineProvider>
    </SafeAreaProvider>
  )
}

export default wrapRootComponent(Layout)

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },

  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
    // On web, phone-first screens smear across desktop widths. Constrain the
    // whole app (screens + bottom nav) to a centered column; the dark body
    // background from app/+html.tsx fills the sides. Web also gets a little
    // top padding since there are no safe-area insets there.
    ...(Platform.OS === 'web'
      ? {
          width: '100%' as const,
          maxWidth: 680,
          alignSelf: 'center' as const,
          paddingTop: 16,
          // react-native-web renders ImageBackground images at natural size;
          // clip the overflow so backdrop art can't spill past the column.
          overflow: 'hidden' as const,
        }
      : null),
  },
})

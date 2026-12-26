import { type ComponentProps, useEffect, useLayoutEffect, useState } from 'react'
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { router, useNavigation } from 'expo-router'
import { MaterialCommunityIcons } from '@expo/vector-icons'
import { supabase } from '../lib/supabase'
import { ensureProfileRow, getMyProfile } from '../lib/profile'
import { discardCurrentTrackedRoute } from '../lib/route-history'
import { getActiveJoinCode, getActiveSessionId } from '../lib/sessions'
import { theme } from '../constants/theme'

const logo = require('../assets/valeria_logo.png')

const FEATURES: readonly {
  icon: ComponentProps<typeof MaterialCommunityIcons>['name']
  title: string
  body: string
}[] = [
  {
    icon: 'sync',
    title: 'Live Tables',
    body: 'Each player scores live.',
  },
  {
    icon: 'crown-outline',
    title: 'Duke Stats',
    body: 'Win rates by duke.',
  },
  {
    icon: 'sword-cross',
    title: 'Solo Mode',
    body: 'Battle the Dark Lord.',
  },
] as const

export default function IndexScreen() {
  const navigation = useNavigation()
  const [checkingAuth, setCheckingAuth] = useState(true)
  // Set for a guest (joined by QR code, no account) who is at a table.
  const [guestTable, setGuestTable] = useState<{ sessionId: string; joinCode: string } | null>(
    null
  )

  useLayoutEffect(() => {
    navigation.setOptions({
      headerBackVisible: false,
      headerLeft: () => null,
    })
  }, [navigation])

  useEffect(() => {
    let mounted = true

    async function bootstrap() {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession()

        if (!mounted) return

        if (!session) {
          setCheckingAuth(false)
          return
        }

        // A guest has no Game Hub or Player ID to set up. Show the way back
        // to their table, next to signing in.
        if (session.user.is_anonymous) {
          const [sessionId, joinCode] = await Promise.all([
            getActiveSessionId(),
            getActiveJoinCode(),
          ])

          if (!mounted) return

          setGuestTable(sessionId ? { sessionId, joinCode: joinCode ?? '' } : null)
          setCheckingAuth(false)
          return
        }

        await ensureProfileRow()
        const profile = await getMyProfile()

        if (!mounted) return

        if (!profile?.public_player_id) {
          discardCurrentTrackedRoute()
          router.replace('/choose-player-id')
          return
        }

        discardCurrentTrackedRoute()
        router.replace('/create-session')
      } catch (error) {
        console.error('Bootstrap failed', error)
        if (mounted) setCheckingAuth(false)
      }
    }

    bootstrap()

    return () => {
      mounted = false
    }
  }, [])

  if (checkingAuth) {
    return (
      <View style={styles.screen}>
        <View style={styles.loadingCard}>
          <ActivityIndicator color={theme.colors.accent} size="large" />
          <Text style={styles.loadingText}>Loading Valeria Score...</Text>
        </View>
      </View>
    )
  }

  return (
    <View style={styles.screen}>
      <View style={styles.content}>
        <View style={styles.heroCard}>
          <View style={styles.logoWrap}>
            <Image source={logo} style={styles.logo} resizeMode="contain" />
          </View>

          <Text style={styles.kicker}>Valeria Score</Text>
          <Text style={styles.title}>Track Every Final Score</Text>
          <Text style={styles.subtitle}>
            A cleaner, faster scoring table for Valeria sessions, duke selection, and live comparison.
          </Text>
        </View>

        <View style={styles.actionsCard}>
          {guestTable ? (
            <Pressable
              style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
              onPress={() => router.replace({ pathname: '/score', params: guestTable })}
            >
              <Text style={styles.primaryButtonText}>Back To Your Table</Text>
            </Pressable>
          ) : null}

          <Pressable
            style={({ pressed }) => [
              guestTable ? styles.secondaryButton : styles.primaryButton,
              pressed && styles.pressed,
            ]}
            onPress={() => router.push('/login')}
          >
            <Text style={styles.primaryButtonText}>Login</Text>
          </Pressable>

          <Pressable
            style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
            onPress={() => router.push('/create-user')}
          >
            <Text style={styles.secondaryButtonText}>Create User</Text>
          </Pressable>
        </View>

        {guestTable ? null : (
          <View style={styles.featureRow}>
            {FEATURES.map((feature) => (
              <View key={feature.title} style={styles.featureCard}>
                <MaterialCommunityIcons
                  name={feature.icon}
                  size={20}
                  color={theme.colors.primaryLight}
                />
                <Text style={styles.featureTitle} numberOfLines={1}>
                  {feature.title}
                </Text>
                <Text style={styles.featureBody} numberOfLines={2}>
                  {feature.body}
                </Text>
              </View>
            ))}
          </View>
        )}

        <Text style={styles.footerText}>
          A fan-made companion for Valeria: Card Kingdoms
        </Text>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  content: {
    flex: 1,
    justifyContent: 'center',
    padding: 20,
  },
  loadingCard: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  loadingText: {
    color: theme.colors.textSecondary,
    fontSize: 14,
    fontWeight: '700',
  },
  heroCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.xxl,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 22,
    alignItems: 'center',
    marginBottom: 14,
    ...theme.shadow.glow,
  },
  logoWrap: {
    width: 210,
    height: 128,
    borderRadius: 22,
    backgroundColor: theme.colors.surfaceRaised,
    borderWidth: 1,
    borderColor: theme.colors.borderSoft,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 10,
    marginBottom: 16,
  },
  logo: {
    width: 178,
    height: 96,
  },
  kicker: {
    color: theme.colors.primaryLight,
    fontSize: 11,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 1.2,
    marginBottom: 6,
  },
  title: {
    ...theme.typography.headline,
    fontSize: 30,
    textAlign: 'center',
    marginBottom: 8,
  },
  subtitle: {
    color: theme.colors.textSecondary,
    fontSize: 14,
    lineHeight: 22,
    textAlign: 'center',
  },
  actionsCard: {
    backgroundColor: theme.colors.surfaceAlt,
    borderRadius: theme.radius.xl,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 14,
    gap: 10,
  },
  primaryButton: {
    backgroundColor: theme.colors.primary,
    borderRadius: theme.radius.lg,
    paddingVertical: 15,
    alignItems: 'center',
    ...theme.shadow.glow,
  },
  primaryButtonText: {
    color: theme.colors.text,
    fontSize: 15,
    fontWeight: '900',
  },
  secondaryButton: {
    backgroundColor: theme.colors.surfaceRaised,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingVertical: 15,
    alignItems: 'center',
  },
  secondaryButtonText: {
    color: theme.colors.text,
    fontSize: 15,
    fontWeight: '800',
  },
  pressed: {
    transform: [{ scale: 0.985 }],
    opacity: 0.94,
  },
  featureRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  featureCard: {
    flex: 1,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 12,
    gap: 4,
    alignItems: 'center',
  },
  featureTitle: {
    color: theme.colors.text,
    fontSize: 12,
    fontWeight: '900',
  },
  featureBody: {
    color: theme.colors.textMuted,
    fontSize: 11,
    lineHeight: 15,
    textAlign: 'center',
  },
  footerText: {
    color: theme.colors.textMuted,
    fontSize: 11,
    textAlign: 'center',
    marginTop: 16,
  },
})

import { useEffect, useState } from 'react'
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  SafeAreaView,
  Text,
  TextInput,
  View,
} from 'react-native'
import { router } from 'expo-router'

import AuthEntryHeroCard from '../components/AuthEntryHeroCard'
import { authEntrySharedStyles as styles } from '../components/auth-entry-shared-styles'
import {
  loadRememberedLoginState,
  persistRememberedLoginState,
} from '../lib/login-remembered-credentials'
import { resolvePostLoginPath } from '../lib/login-screen-state'
import { ensureProfileRow, getMyProfile } from '../lib/profile'
import { supabase } from '../lib/supabase'

export default function LoginScreen() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [rememberMe, setRememberMe] = useState(false)
  const [loading, setLoading] = useState(false)
  const [hydrating, setHydrating] = useState(true)

  useEffect(() => {
    let mounted = true

    async function loadRememberedCredentials() {
      try {
        const rememberedState = await loadRememberedLoginState()

        if (!mounted) return

        setRememberMe(rememberedState.rememberMe)
        setEmail(rememberedState.email)
        setPassword(rememberedState.password)
      } catch (err) {
        console.error('Failed to load remembered credentials', err)
      } finally {
        if (mounted) setHydrating(false)
      }
    }

    void loadRememberedCredentials()

    return () => {
      mounted = false
    }
  }, [])

  async function handleLogin() {
    const safeEmail = email.trim().toLowerCase()

    if (!safeEmail || !password) {
      Alert.alert('Missing info', 'Enter your email and password.')
      return
    }

    try {
      setLoading(true)

      const { error } = await supabase.auth.signInWithPassword({
        email: safeEmail,
        password,
      })

      if (error) throw error

      await persistRememberedLoginState(rememberMe, safeEmail, password)

      await ensureProfileRow()
      const profile = await getMyProfile()

      router.replace(resolvePostLoginPath(profile?.public_player_id))
    } catch (err: any) {
      Alert.alert('Login failed', err?.message ?? 'Unknown error')
    } finally {
      setLoading(false)
    }
  }

  async function handleToggleRememberMe() {
    const nextValue = !rememberMe
    setRememberMe(nextValue)

    if (!nextValue) {
      try {
        await persistRememberedLoginState(false, '', '')
      } catch (err) {
        console.error('Failed to clear remembered credentials', err)
      }
    }
  }

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.content}>
          <AuthEntryHeroCard
            title="Login"
            subtitle="Sign in to continue to your sessions and scores."
          />

          <View style={styles.formCard}>
            <Text style={styles.label}>Email</Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              placeholder="you@example.com"
              placeholderTextColor="#A79BC9"
              style={styles.input}
              editable={!hydrating && !loading}
            />

            <Text style={styles.label}>Password</Text>
            <TextInput
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="Password"
              placeholderTextColor="#A79BC9"
              style={styles.input}
              editable={!hydrating && !loading}
            />

            <Pressable
              style={({ pressed }) => [styles.rememberRow, pressed && styles.pressed]}
              onPress={handleToggleRememberMe}
              disabled={loading}
            >
              <View style={[styles.checkbox, rememberMe && styles.checkboxChecked]}>
                {rememberMe ? <Text style={styles.checkmark}>{'\u2713'}</Text> : null}
              </View>
              <Text style={styles.rememberText}>Remember Me</Text>
            </Pressable>

            <Pressable
              style={({ pressed }) => [
                styles.primaryButton,
                pressed && styles.pressed,
                (loading || hydrating) && styles.buttonDisabled,
              ]}
              onPress={handleLogin}
              disabled={loading || hydrating}
            >
              <Text style={styles.primaryButtonText}>
                {loading ? 'Logging In...' : 'Login'}
              </Text>
            </Pressable>

            <Pressable
              style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
              onPress={() => router.replace('/')}
              disabled={loading}
            >
              <Text style={styles.secondaryButtonText}>Back</Text>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}

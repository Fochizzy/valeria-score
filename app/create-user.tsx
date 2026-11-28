import { useState } from 'react'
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
  getCreateUserValidationError,
  resolveCreateUserRoute,
} from '../lib/create-user-screen-state'
import { ensureProfileRow, getMyProfile } from '../lib/profile'
import { supabase } from '../lib/supabase'

export default function CreateUserScreen() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleCreateUser() {
    const safeEmail = email.trim().toLowerCase()
    const safeName = displayName.trim()
    const validationError = getCreateUserValidationError({
      email: safeEmail,
      password,
    })

    if (validationError) {
      Alert.alert(validationError.title, validationError.message)
      return
    }

    try {
      setLoading(true)

      const { data, error } = await supabase.auth.signUp({
        email: safeEmail,
        password,
        options: {
          data: {
            display_name: safeName,
          },
        },
      })

      if (error) throw error

      if (!data.session) {
        Alert.alert(
          'Check your email',
          'Your account was created. Confirm your email, then log in.'
        )
        router.replace(resolveCreateUserRoute({ hasSession: false, publicPlayerId: null }))
        return
      }

      await ensureProfileRow()
      const profile = await getMyProfile()

      router.replace(
        resolveCreateUserRoute({
          hasSession: true,
          publicPlayerId: profile?.public_player_id,
        })
      )
    } catch (err: any) {
      Alert.alert('Create user failed', err?.message ?? 'Unknown error')
    } finally {
      setLoading(false)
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
            title="Create User"
            subtitle="Create your account, then choose your public player ID."
          />

          <View style={styles.formCard}>
            <Text style={styles.label}>Display Name</Text>
            <TextInput
              value={displayName}
              onChangeText={setDisplayName}
              autoCapitalize="words"
              autoCorrect={false}
              placeholder="Example: Izzy"
              placeholderTextColor="#A79BC9"
              style={styles.input}
              editable={!loading}
            />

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
              editable={!loading}
            />

            <Text style={styles.label}>Password</Text>
            <TextInput
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="At least 6 characters"
              placeholderTextColor="#A79BC9"
              style={styles.input}
              editable={!loading}
            />

            <Pressable
              style={({ pressed }) => [
                styles.primaryButton,
                pressed && styles.pressed,
                loading && styles.buttonDisabled,
              ]}
              onPress={handleCreateUser}
              disabled={loading}
            >
              <Text style={styles.primaryButtonText}>
                {loading ? 'Creating User...' : 'Create User'}
              </Text>
            </Pressable>

            <Pressable
              style={({ pressed }) => [
                styles.secondaryButton,
                pressed && styles.pressed,
                loading && styles.buttonDisabled,
              ]}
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

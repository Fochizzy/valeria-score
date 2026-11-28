import { useState } from 'react'
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native'
import { router } from 'expo-router'

import AuthEntryHeroCard from '../components/AuthEntryHeroCard'
import { authEntrySharedStyles as styles } from '../components/auth-entry-shared-styles'
import {
  buildAuthSubmissionInput,
  resolveAuthSuccessRoute,
} from '../lib/auth-screen-state'
import { supabase } from '../lib/supabase'

export default function AuthScreen() {
  const [displayName, setDisplayName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)

  async function signUp() {
    const submission = buildAuthSubmissionInput({
      displayName,
      email,
      password,
    })

    try {
      setLoading(true)

      const { error } = await supabase.auth.signUp({
        email: submission.email,
        password: submission.password,
        options: {
          data: {
            display_name: submission.displayName,
          },
        },
      })

      if (error) throw error
      Alert.alert('Success', 'Account created. You can now use the app.')
      router.replace(resolveAuthSuccessRoute())
    } catch (err: any) {
      Alert.alert('Sign up failed', err.message ?? 'Unknown error')
    } finally {
      setLoading(false)
    }
  }

  async function signIn() {
    const submission = buildAuthSubmissionInput({
      displayName,
      email,
      password,
    })

    try {
      setLoading(true)

      const { error } = await supabase.auth.signInWithPassword({
        email: submission.email,
        password: submission.password,
      })

      if (error) throw error
      router.replace(resolveAuthSuccessRoute())
    } catch (err: any) {
      Alert.alert('Sign in failed', err.message ?? 'Unknown error')
    } finally {
      setLoading(false)
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.content}>
          <AuthEntryHeroCard
            kicker="Valeria Score Ledger"
            title="Enter the Realm"
            subtitle="Sign in to track your duke, record final scoring, and compare totals across the table."
          />

          <View style={styles.formCard}>
            <Text style={styles.sectionTitle}>Player Access</Text>

            <TextInput
              placeholder="Display Name"
              placeholderTextColor="#A79BC9"
              value={displayName}
              onChangeText={setDisplayName}
              style={styles.input}
              autoCapitalize="words"
              editable={!loading}
            />

            <TextInput
              placeholder="Email"
              placeholderTextColor="#A79BC9"
              value={email}
              onChangeText={setEmail}
              style={styles.input}
              autoCapitalize="none"
              keyboardType="email-address"
              editable={!loading}
            />

            <TextInput
              placeholder="Password"
              placeholderTextColor="#A79BC9"
              value={password}
              onChangeText={setPassword}
              style={styles.input}
              secureTextEntry
              editable={!loading}
            />

            <Pressable
              style={({ pressed }) => [
                styles.primaryButton,
                pressed && styles.pressed,
                loading && styles.buttonDisabled,
              ]}
              onPress={signUp}
              disabled={loading}
            >
              <Text style={styles.primaryButtonText}>
                {loading ? 'Working...' : 'Create Account'}
              </Text>
            </Pressable>

            <Pressable
              style={({ pressed }) => [
                styles.secondaryButton,
                pressed && styles.pressed,
                loading && styles.buttonDisabled,
              ]}
              onPress={signIn}
              disabled={loading}
            >
              <Text style={styles.secondaryButtonText}>Sign In</Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

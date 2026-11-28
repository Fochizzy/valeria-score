import { useCallback, useEffect, useState } from 'react'
import { Alert, RefreshControl, ScrollView } from 'react-native'
import { router } from 'expo-router'

import CreateSessionHeroCard from '../components/CreateSessionHeroCard'
import InProgressSessionsSection from '../components/InProgressSessionsSection'
import { createSessionSharedStyles as styles } from '../components/create-session-shared-styles'
import { supabase } from '../lib/supabase'
import {
  createGameSession,
  deleteInProgressSession,
  getMyInProgressSessions,
  type InProgressSession,
} from '../lib/create-session'
import { setActiveJoinCode, setActiveSessionId } from '../lib/sessions'
import { theme } from '../constants/theme'

export default function CreateSessionScreen() {
  const [creating, setCreating] = useState(false)
  const [loadingSessions, setLoadingSessions] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [sessions, setSessions] = useState<InProgressSession[]>([])
  const [deletingId, setDeletingId] = useState('')
  const [loggingOut, setLoggingOut] = useState(false)

  const loadSessions = useCallback(async () => {
    try {
      setLoadingSessions(true)
      const data = await getMyInProgressSessions()
      setSessions(data)
    } catch (err: any) {
      Alert.alert('Load failed', err?.message ?? 'Unknown error')
    } finally {
      setLoadingSessions(false)
    }
  }, [])

  useEffect(() => {
    loadSessions()
  }, [loadSessions])

  async function handleLogout() {
    try {
      setLoggingOut(true)
      const { error } = await supabase.auth.signOut()
      if (error) throw error
      router.replace('/')
    } catch (err: any) {
      Alert.alert('Logout failed', err?.message ?? 'Unknown error')
    } finally {
      setLoggingOut(false)
    }
  }

  async function handleRefresh() {
    try {
      setRefreshing(true)
      const data = await getMyInProgressSessions()
      setSessions(data)
    } catch (err: any) {
      Alert.alert('Refresh failed', err?.message ?? 'Unknown error')
    } finally {
      setRefreshing(false)
    }
  }

  async function handleCreateSession() {
    try {
      setCreating(true)
      const { session } = await createGameSession()

      await setActiveSessionId(String(session.id))
      await setActiveJoinCode(String(session.join_code))

      router.replace({
        pathname: '/duke-select',
        params: {
          sessionId: String(session.id),
          joinCode: String(session.join_code),
        },
      })
    } catch (err: any) {
      Alert.alert('Create session failed', err?.message ?? 'Unknown error')
    } finally {
      setCreating(false)
    }
  }

  async function handleResumeSession(session: InProgressSession) {
    try {
      await setActiveSessionId(String(session.id))
      await setActiveJoinCode(String(session.join_code))

      router.push({
        pathname: '/score',
        params: {
          sessionId: String(session.id),
          joinCode: String(session.join_code),
        },
      })
    } catch (err: any) {
      Alert.alert('Resume failed', err?.message ?? 'Unknown error')
    }
  }

  function handleDeleteSession(session: InProgressSession) {
    Alert.alert(
      'Delete session?',
      'This removes the session if it has no locked scores yet.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              setDeletingId(session.id)
              await deleteInProgressSession(session.id)
              setSessions((current) => current.filter((item) => item.id !== session.id))
            } catch (err: any) {
              Alert.alert('Delete failed', err?.message ?? 'Unknown error')
            } finally {
              setDeletingId('')
            }
          },
        },
      ]
    )
  }

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={handleRefresh}
          tintColor={theme.colors.accent}
        />
      }
      showsVerticalScrollIndicator={false}
    >
      <CreateSessionHeroCard
        creating={creating}
        loggingOut={loggingOut}
        onCreateSession={handleCreateSession}
        onLogout={handleLogout}
      />

      <InProgressSessionsSection
        deletingId={deletingId}
        loadingSessions={loadingSessions}
        sessions={sessions}
        onDeleteSession={handleDeleteSession}
        onResumeSession={handleResumeSession}
      />
    </ScrollView>
  )
}

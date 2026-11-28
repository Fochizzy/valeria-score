import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Alert,
  RefreshControl,
  ScrollView,
} from 'react-native'
import { router } from 'expo-router'

import ManageDataHeroCard from '../components/ManageDataHeroCard'
import ManageDataQuickActionsCard from '../components/ManageDataQuickActionsCard'
import ManageGuestProfilesSection from '../components/ManageGuestProfilesSection'
import ManageOwnedSessionsSection from '../components/ManageOwnedSessionsSection'
import { manageDataSharedStyles as styles } from '../components/manage-data-shared-styles'
import { theme } from '../constants/theme'
import {
  deleteManagedAccountAndData,
  deleteManagedGuestProfile,
  deleteManagedOwnedSession,
  removeManagedUserHistory,
} from '../lib/manage-data-actions'
import { loadManageDataScreenData } from '../lib/manage-data-loader'
import {
  buildManageDataSummary,
  type ManageDataGuestProfileRow,
  type ManageDataSessionRow,
} from '../lib/manage-data-screen-state'

export default function ManageDataScreen() {
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [working, setWorking] = useState(false)

  const [userId, setUserId] = useState<string | null>(null)
  const [guestProfiles, setGuestProfiles] = useState<ManageDataGuestProfileRow[]>([])
  const [ownedSessions, setOwnedSessions] = useState<ManageDataSessionRow[]>([])

  const { guestCount, sessionCount } = useMemo(
    () => buildManageDataSummary({ guestProfiles, ownedSessions }),
    [guestProfiles, ownedSessions]
  )

  const load = useCallback(async () => {
    setLoading(true)

    try {
      const nextData = await loadManageDataScreenData()
      setUserId(nextData.userId)
      setGuestProfiles(nextData.guestProfiles)
      setOwnedSessions(nextData.ownedSessions)
    } catch (err: any) {
      Alert.alert('Load failed', err?.message ?? 'Unknown error')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const onRefresh = useCallback(async () => {
    try {
      setRefreshing(true)
      await load()
    } finally {
      setRefreshing(false)
    }
  }, [load])

  const handleDeleteGuestProfile = useCallback(
    async (guestId: string, guestLabel: string) => {
      if (!userId) return

      Alert.alert(
        'Delete guest profile?',
        `Delete ${guestLabel} and remove its score history?`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Delete',
            style: 'destructive',
            onPress: async () => {
              try {
                setWorking(true)
                await deleteManagedGuestProfile(guestId, userId)
                await load()
              } catch (err: any) {
                Alert.alert('Delete failed', err?.message ?? 'Unknown error')
              } finally {
                setWorking(false)
              }
            },
          },
        ]
      )
    },
    [load, userId]
  )

  const removeMyHistory = useCallback(async () => {
    if (!userId) return

    Alert.alert(
      'Remove yourself from history?',
      'This removes your own scores, your guest-created scores, and your joined player entries from history. It does not delete whole games created by other people.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove Me',
          style: 'destructive',
          onPress: async () => {
            try {
              setWorking(true)
              await removeManagedUserHistory(userId)
              Alert.alert('Done', 'Your history entries were removed.')
              await load()
            } catch (err: any) {
              Alert.alert('Remove failed', err?.message ?? 'Unknown error')
            } finally {
              setWorking(false)
            }
          },
        },
      ]
    )
  }, [load, userId])

  const handleDeleteOwnedSession = useCallback(
    async (session: ManageDataSessionRow) => {
      if (!userId) return

      Alert.alert(
        'Delete full game?',
        'This deletes the whole game, all scores, and all joined players for that session.',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Delete Game',
            style: 'destructive',
            onPress: async () => {
              try {
                setWorking(true)
                await deleteManagedOwnedSession(session.id, userId)
                await load()
              } catch (err: any) {
                Alert.alert('Delete failed', err?.message ?? 'Unknown error')
              } finally {
                setWorking(false)
              }
            },
          },
        ]
      )
    },
    [load, userId]
  )

  const deleteAllSupabaseData = useCallback(async () => {
    Alert.alert(
      'Delete Supabase account and data?',
      'This permanently deletes your app data and your Supabase Auth account. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Everything',
          style: 'destructive',
          onPress: async () => {
            try {
              setWorking(true)
              await deleteManagedAccountAndData()
              Alert.alert('Account deleted', 'Your Supabase data and account were deleted.')
              router.replace('/')
            } catch (err: any) {
              Alert.alert('Delete failed', err?.message ?? 'Unknown error')
            } finally {
              setWorking(false)
            }
          },
        },
      ]
    )
  }, [])

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          tintColor={theme.colors.accent}
        />
      }
      showsVerticalScrollIndicator={false}
    >
      <ManageDataHeroCard />

      <ManageDataQuickActionsCard
        disabled={working || loading}
        onRemoveMyHistory={removeMyHistory}
        onDeleteAllSupabaseData={deleteAllSupabaseData}
      />

      <ManageGuestProfilesSection
        loading={loading}
        working={working}
        guestProfiles={guestProfiles}
        guestCount={guestCount}
        onDeleteGuestProfile={handleDeleteGuestProfile}
      />

      <ManageOwnedSessionsSection
        loading={loading}
        working={working}
        ownedSessions={ownedSessions}
        sessionCount={sessionCount}
        onDeleteOwnedSession={handleDeleteOwnedSession}
      />
    </ScrollView>
  )
}

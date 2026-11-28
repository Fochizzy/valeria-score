import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react'
import {
  Alert,
  ScrollView,
  Share,
  Text,
  TouchableOpacity,
  View,
} from 'react-native'
import { useLocalSearchParams, useNavigation, router } from 'expo-router'

import CompareActionsCard from '../components/CompareActionsCard'
import CompareLeaderCard from '../components/CompareLeaderCard'
import CompareSessionHero from '../components/CompareSessionHero'
import CompareStandingsSection from '../components/CompareStandingsSection'
import { compareSharedStyles as styles } from '../components/compare-shared-styles'
import { finalizeGameStats } from '../lib/finalizeGameStats'
import { subscribeToPlayerScores } from '../lib/realtime'
import {
  type CompareEntry,
} from '../lib/compare-screen-data'
import { loadCompareScreenEntries } from '../lib/compare-screen-loader'
import {
  buildCompareResultsShareMessage,
  resolveCompareActionState,
  resolveCompareLeader,
} from '../lib/compare-view-state'
import { supabase } from '../lib/supabase'

export default function CompareScreen() {
  const { sessionId, joinCode } = useLocalSearchParams<{
    sessionId: string
    joinCode?: string
  }>()

  const navigation = useNavigation()

  const [scores, setScores] = useState<CompareEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [sharing, setSharing] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)
  const [finishing, setFinishing] = useState(false)
  const [livePulse, setLivePulse] = useState(false)

  const safeJoinCode = useMemo(() => {
    return typeof joinCode === 'string' ? joinCode : '------'
  }, [joinCode])

  const { canShare, canFinish } = useMemo(
    () =>
      resolveCompareActionState({
        entries: scores,
        sharing,
        finishing,
      }),
    [finishing, scores, sharing]
  )
  const leader = useMemo(() => resolveCompareLeader(scores), [scores])

  const fetchScores = useCallback(
    async (showLoading = false) => {
      if (!sessionId) return

      try {
        if (showLoading) setLoading(true)
        setScores(await loadCompareScreenEntries(sessionId))
      } catch (err: any) {
        Alert.alert('Load failed', err?.message ?? 'Unknown error')
      } finally {
        if (showLoading) setLoading(false)
      }
    },
    [sessionId]
  )

  const handleCreateSession = useCallback(() => {
    router.replace('/create-session')
  }, [])

  const goToPlayerStats = useCallback(() => {
    router.push('/player-stats')
  }, [])

  const goToDukeStats = useCallback(() => {
    router.push('/duke-stats')
  }, [])

  const goToManageData = useCallback(() => {
    router.push('/manage-data')
  }, [])

  const addGuest = useCallback(() => {
    router.push({
      pathname: '/guest-player',
      params: {
        sessionId,
        joinCode: safeJoinCode,
      },
    })
  }, [safeJoinCode, sessionId])

  const handleLogout = useCallback(async () => {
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
  }, [])

  const deleteSession = useCallback(async () => {
    if (!sessionId) return

    try {
      setDeleting(true)

      const { error: scoresError } = await supabase
        .from('player_scores')
        .delete()
        .eq('session_id', sessionId)

      if (scoresError) throw scoresError

      const { error: playersError } = await supabase
        .from('session_players')
        .delete()
        .eq('session_id', sessionId)

      if (playersError) throw playersError

      const { error: sessionError } = await supabase
        .from('game_sessions')
        .delete()
        .eq('id', sessionId)

      if (sessionError) throw sessionError

      router.replace('/create-session')
    } catch (err: any) {
      Alert.alert('Delete failed', err?.message ?? 'Unknown error')
    } finally {
      setDeleting(false)
    }
  }, [sessionId])

  const handleFinishGame = useCallback(async () => {
    if (!sessionId) return

    if (scores.length === 0) {
      Alert.alert('No scores yet', 'Add at least one score before finishing the game.')
      return
    }

    Alert.alert(
      'Finish game?',
      'This will lock all saved scores, rank players, mark the winner, and write stats.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Finish Game',
          style: 'destructive',
          onPress: async () => {
            try {
              setFinishing(true)

              const { error: lockError } = await supabase
                .from('player_scores')
                .update({
                  game_locked: true,
                  updated_at: new Date().toISOString(),
                })
                .eq('session_id', sessionId)

              if (lockError) throw lockError

              await finalizeGameStats(sessionId)
              await fetchScores(false)

              Alert.alert(
                'Game finished',
                'Scores were locked, ranked, and stats were finalized.'
              )
            } catch (err: any) {
              Alert.alert('Finish failed', err?.message ?? 'Unknown error')
            } finally {
              setFinishing(false)
            }
          },
        },
      ]
    )
  }, [fetchScores, scores.length, sessionId])

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <TouchableOpacity
          onPress={() =>
            Alert.alert('Menu', '', [
              { text: 'Add Guest', onPress: addGuest },
              { text: 'Player Stats', onPress: goToPlayerStats },
              { text: 'Duke Stats', onPress: goToDukeStats },
              { text: 'Manage Data', onPress: goToManageData },
              { text: 'New Session', onPress: handleCreateSession },
              { text: 'Logout', onPress: handleLogout },
              {
                text: 'Delete Session',
                style: 'destructive',
                onPress: deleteSession,
              },
              { text: 'Cancel', style: 'cancel' },
            ])
          }
          style={styles.headerMenuButton}
        >
          <Text style={styles.headerMenuText}>...</Text>
        </TouchableOpacity>
      ),
    })
  }, [
    navigation,
    addGuest,
    goToPlayerStats,
    goToDukeStats,
    goToManageData,
    handleCreateSession,
    handleLogout,
    deleteSession,
  ])

  useEffect(() => {
    void fetchScores(true)

    if (!sessionId) return

    const unsubscribe = subscribeToPlayerScores(sessionId, () => {
      setLivePulse(true)
      void fetchScores(false)
      setTimeout(() => setLivePulse(false), 900)
    })

    return unsubscribe
  }, [fetchScores, sessionId])

  const shareResults = useCallback(async () => {
    try {
      setSharing(true)

      await Share.share({
        title: 'Valeria Results',
        message: buildCompareResultsShareMessage(scores),
      })
    } catch (err: any) {
      Alert.alert('Share failed', err?.message ?? 'Unknown error')
    } finally {
      setSharing(false)
    }
  }, [scores])

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <CompareSessionHero
        joinCode={safeJoinCode}
        livePulse={livePulse}
        canShare={canShare}
        sharing={sharing}
        canFinish={canFinish}
        finishing={finishing}
        onShare={shareResults}
        onFinishGame={handleFinishGame}
      />

      <CompareLeaderCard leader={leader} />

      <CompareStandingsSection scores={scores} loading={loading} />

      <CompareActionsCard
        sharing={sharing}
        finishing={finishing}
        loggingOut={loggingOut}
        canFinish={canFinish}
        onShare={shareResults}
        onAddGuest={addGuest}
        onFinishGame={handleFinishGame}
        onPlayerStats={goToPlayerStats}
        onDukeStats={goToDukeStats}
        onManageData={goToManageData}
        onNewSession={handleCreateSession}
        onLogout={handleLogout}
      />

      {deleting ? (
        <View style={styles.statusCard}>
          <Text style={styles.statusTitle}>Deleting session...</Text>
          <Text style={styles.statusText}>
            Removing scores, players, and session record.
          </Text>
        </View>
      ) : null}
    </ScrollView>
  )
}

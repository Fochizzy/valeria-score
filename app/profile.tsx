import { useCallback, useEffect, useMemo, useState } from 'react'
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native'

import { theme } from '../constants/theme'
import { formatDukeName } from '../lib/duke-names'
import { loadProfileScreenData } from '../lib/profile-screen-loader'
import {
  buildProfileSummary,
  formatProfileDate,
  type ProfileGuestProfile,
  type ProfileGuestStat,
  type ProfileSessionStat,
} from '../lib/profile-screen-state'

export default function ProfileScreen() {
  const [displayName, setDisplayName] = useState('Player')
  const [history, setHistory] = useState<ProfileSessionStat[]>([])
  const [refreshing, setRefreshing] = useState(false)
  const [sharedGuestProfiles, setSharedGuestProfiles] = useState<ProfileGuestProfile[]>([])
  const [guestStats, setGuestStats] = useState<Record<string, ProfileGuestStat>>({})

  const load = useCallback(async () => {
    const nextData = await loadProfileScreenData()
    setDisplayName(nextData.displayName)
    setHistory(nextData.history)
    setSharedGuestProfiles(nextData.sharedGuestProfiles)
    setGuestStats(nextData.guestStats)
  }, [])

  useEffect(() => {
    load().catch(console.error)
  }, [load])

  const onRefresh = useCallback(async () => {
    try {
      setRefreshing(true)
      await load()
    } finally {
      setRefreshing(false)
    }
  }, [load])

  const summary = useMemo(() => buildProfileSummary(history), [history])

  return (
    <ScrollView
      style={styles.container}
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
      <View style={styles.heroCard}>
        <Text style={styles.kicker}>Player Record</Text>
        <Text style={styles.title}>{displayName}</Text>
        <Text style={styles.subtitle}>
          Long-term session history, duke usage, and comparative win/loss record.
        </Text>
      </View>

      <View style={styles.statsGrid}>
        <View style={styles.statCard}>
          <Text style={styles.statLabel}>Games</Text>
          <Text style={styles.statValue}>{summary.totalGames}</Text>
        </View>

        <View style={styles.statCard}>
          <Text style={styles.statLabel}>Wins</Text>
          <Text style={styles.statValue}>{summary.wins}</Text>
        </View>

        <View style={styles.statCard}>
          <Text style={styles.statLabel}>Losses</Text>
          <Text style={styles.statValue}>{summary.losses}</Text>
        </View>

        <View style={styles.statCard}>
          <Text style={styles.statLabel}>Avg Finish</Text>
          <Text style={styles.statValue}>{summary.averageFinish}</Text>
        </View>
      </View>

      <View style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>Most Used Dukes</Text>

        {summary.topDukes.length === 0 ? (
          <Text style={styles.emptyText}>No completed games yet.</Text>
        ) : (
          summary.topDukes.map(([slug, count]) => (
            <View key={slug} style={styles.row}>
              <Text style={styles.rowLabel}>{formatDukeName(slug)}</Text>
              <Text style={styles.rowValue}>{count}</Text>
            </View>
          ))
        )}
      </View>

      <View style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>Shared Guest Profiles</Text>

        {sharedGuestProfiles.length === 0 ? (
          <Text style={styles.emptyText}>No guest profiles used yet.</Text>
        ) : (
          sharedGuestProfiles.map((guest) => {
            const stats = guestStats[guest.id] ?? {
              wins: 0,
              losses: 0,
              topDuke: '',
              totalGames: 0,
            }

            return (
              <View key={guest.id} style={styles.guestCard}>
                <Text style={styles.guestName}>{guest.display_name}</Text>
                <Text style={styles.guestMeta}>
                  {guest.contact_email || 'No email'} {'\u2022'} ID: {guest.public_player_id}
                </Text>
                <Text style={styles.guestMeta}>Games: {stats.totalGames}</Text>
                <Text style={styles.guestMeta}>Wins: {stats.wins}</Text>
                <Text style={styles.guestMeta}>Losses: {stats.losses}</Text>
                <Text style={styles.guestMeta}>
                  Favorite Duke: {stats.topDuke ? formatDukeName(stats.topDuke) : 'None yet'}
                </Text>
              </View>
            )
          })
        )}
      </View>

      <View style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>Game History</Text>

        {history.length === 0 ? (
          <Text style={styles.emptyText}>
            No saved sessions yet. Finish a score sheet to build your profile history.
          </Text>
        ) : (
          history.map((game) => (
            <View key={`${game.sessionId}-${game.updatedAt}`} style={styles.historyCard}>
              <View style={styles.historyTop}>
                <Text style={styles.historyDuke}>{formatDukeName(game.dukeSlug)}</Text>
                <Text style={styles.historyScore}>{game.totalScore}</Text>
              </View>

              <Text style={styles.historyMeta}>
                Finish: #{game.rank} of {game.playerCount}
              </Text>
              <Text style={styles.historyMeta}>Played: {formatProfileDate(game.updatedAt)}</Text>
              <Text style={styles.historyMeta}>Session: {game.sessionId}</Text>
            </View>
          ))
        )}
      </View>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#140F1F',
  },

  content: {
    padding: 16,
    paddingBottom: 36,
  },

  heroCard: {
    backgroundColor: '#1E152C',
    borderRadius: 24,
    padding: 20,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#4F3A72',
  },

  kicker: {
    color: '#BCAEE0',
    fontSize: 11,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 1.1,
    marginBottom: 6,
  },

  title: {
    color: '#FFF8FF',
    fontSize: 28,
    fontWeight: '900',
    marginBottom: 8,
  },

  subtitle: {
    color: '#CFC3E8',
    fontSize: 14,
    lineHeight: 21,
  },

  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    marginBottom: 14,
  },

  statCard: {
    width: '48.5%',
    backgroundColor: '#1E152C',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: '#4F3A72',
    marginBottom: 10,
  },

  statLabel: {
    color: '#C6B6EA',
    fontSize: 12,
    fontWeight: '900',
    textTransform: 'uppercase',
    marginBottom: 6,
  },

  statValue: {
    color: '#FFFFFF',
    fontSize: 26,
    fontWeight: '900',
  },

  sectionCard: {
    backgroundColor: '#1E152C',
    borderRadius: 24,
    padding: 18,
    borderWidth: 1,
    borderColor: '#4F3A72',
    marginBottom: 14,
  },

  sectionTitle: {
    color: '#FFF8FF',
    fontSize: 20,
    fontWeight: '900',
    marginBottom: 12,
  },

  emptyText: {
    color: '#CFC3E8',
    fontSize: 14,
    lineHeight: 21,
  },

  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: '#312346',
  },

  rowLabel: {
    color: '#E6D8FF',
    fontSize: 14,
    fontWeight: '800',
    flex: 1,
    paddingRight: 12,
  },

  rowValue: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '900',
  },

  guestCard: {
    backgroundColor: '#241836',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#4F3A72',
    padding: 14,
    marginBottom: 10,
  },

  guestName: {
    color: '#FFF8FF',
    fontSize: 16,
    fontWeight: '900',
    marginBottom: 6,
  },

  guestMeta: {
    color: '#CFC3E8',
    fontSize: 13,
    lineHeight: 20,
  },

  historyCard: {
    backgroundColor: '#241836',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#4F3A72',
    padding: 14,
    marginBottom: 10,
  },

  historyTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
    alignItems: 'center',
  },

  historyDuke: {
    color: '#FFF8FF',
    fontSize: 16,
    fontWeight: '900',
    flex: 1,
    paddingRight: 12,
  },

  historyScore: {
    color: '#FFFFFF',
    fontSize: 24,
    fontWeight: '900',
  },

  historyMeta: {
    color: '#CFC3E8',
    fontSize: 13,
    lineHeight: 20,
  },
})

import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'

import { theme } from '../constants/theme'
import { formatDukeName } from '../lib/duke-names'
import type { PlayerStatsTimeWindow } from '../lib/player-stats-screen-state'

type PlayerStatsFiltersCardProps = {
  query: string
  timeWindow: PlayerStatsTimeWindow
  dukeFilter: string
  dukeOptions: string[]
  onQueryChange: (text: string) => void
  onTimeWindowChange: (timeWindow: PlayerStatsTimeWindow) => void
  onDukeFilterChange: (slug: string) => void
}

export function PlayerStatsFiltersCard({
  query,
  timeWindow,
  dukeFilter,
  dukeOptions,
  onQueryChange,
  onTimeWindowChange,
  onDukeFilterChange,
}: PlayerStatsFiltersCardProps) {
  return (
    <View style={styles.heroCard}>
      <Text style={styles.kicker}>Global Leaderboard</Text>
      <Text style={styles.title}>Player Stats</Text>
      <Text style={styles.subtitle}>
        Search any player or guest by Player ID, then tap a row for duke breakdown.
      </Text>

      <TextInput
        value={query}
        onChangeText={onQueryChange}
        placeholder="Search Player ID or name"
        placeholderTextColor={theme.colors.textMuted}
        style={styles.input}
        autoCapitalize="characters"
        autoCorrect={false}
      />

      <View style={styles.filterRow}>
        <Pressable
          style={[styles.filterChip, timeWindow === 'all' && styles.filterChipActive]}
          onPress={() => onTimeWindowChange('all')}
        >
          <Text
            style={[styles.filterChipText, timeWindow === 'all' && styles.filterChipTextActive]}
          >
            All
          </Text>
        </Pressable>

        <Pressable
          style={[styles.filterChip, timeWindow === '30d' && styles.filterChipActive]}
          onPress={() => onTimeWindowChange('30d')}
        >
          <Text
            style={[styles.filterChipText, timeWindow === '30d' && styles.filterChipTextActive]}
          >
            30 Days
          </Text>
        </Pressable>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.dukeRow}>
        <Pressable
          style={[styles.dukeChip, dukeFilter === 'all' && styles.dukeChipActive]}
          onPress={() => onDukeFilterChange('all')}
        >
          <Text style={[styles.dukeChipText, dukeFilter === 'all' && styles.dukeChipTextActive]}>
            All Dukes
          </Text>
        </Pressable>

        {dukeOptions.map((slug) => (
          <Pressable
            key={slug}
            style={[styles.dukeChip, dukeFilter === slug && styles.dukeChipActive]}
            onPress={() => onDukeFilterChange(slug)}
          >
            <Text
              style={[styles.dukeChipText, dukeFilter === slug && styles.dukeChipTextActive]}
            >
              {formatDukeName(slug)}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  heroCard: {
    backgroundColor: theme.colors.surfaceAlt,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 14,
    marginBottom: 12,
    ...theme.shadow.card,
  },

  kicker: {
    color: theme.colors.textMuted,
    fontSize: 11,
    fontWeight: '900',
    textTransform: 'uppercase',
    marginBottom: 6,
    letterSpacing: 1,
  },

  title: {
    color: theme.colors.text,
    fontSize: 26,
    fontWeight: '900',
    marginBottom: 6,
  },

  subtitle: {
    color: theme.colors.textSecondary,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '700',
    marginBottom: 10,
  },

  input: {
    backgroundColor: theme.colors.backgroundAlt,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
    color: theme.colors.text,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 10,
  },

  filterRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10,
  },

  filterChip: {
    flex: 1,
    backgroundColor: theme.colors.surfaceRaised,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingVertical: 10,
  },

  filterChipActive: {
    backgroundColor: theme.colors.accent,
    borderColor: theme.colors.accent,
  },

  filterChipText: {
    color: theme.colors.text,
    textAlign: 'center',
    fontWeight: '800',
    fontSize: 13,
  },

  filterChipTextActive: {
    color: theme.colors.background,
  },

  dukeRow: {
    marginTop: 2,
  },

  dukeChip: {
    backgroundColor: theme.colors.surfaceRaised,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginRight: 8,
  },

  dukeChipActive: {
    backgroundColor: theme.colors.accent,
    borderColor: theme.colors.accent,
  },

  dukeChipText: {
    color: theme.colors.text,
    fontSize: 12,
    fontWeight: '800',
  },

  dukeChipTextActive: {
    color: theme.colors.background,
  },
})

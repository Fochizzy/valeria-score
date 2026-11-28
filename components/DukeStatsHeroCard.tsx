import { StyleSheet, Text, TextInput, View } from 'react-native'

import { theme } from '../constants/theme'
import type { ResolvedDukeStatsRow } from '../lib/duke-stats-data'

function pct(value: number | null | undefined) {
  return `${Number(value ?? 0).toFixed(1)}%`
}

type DukeStatsHeroCardProps = {
  visibleCount: number
  search: string
  summary: ResolvedDukeStatsRow | null
  onSearchChange: (value: string) => void
}

export default function DukeStatsHeroCard({
  visibleCount,
  search,
  summary,
  onSearchChange,
}: DukeStatsHeroCardProps) {
  return (
    <View style={styles.heroCard}>
      <View style={styles.heroTopRow}>
        <View style={styles.copyWrap}>
          <Text style={styles.kicker}>Global Analytics</Text>
          <Text style={styles.title}>Duke Stats</Text>
        </View>

        <View style={styles.topBadge}>
          <Text style={styles.topBadgeText}>{visibleCount}</Text>
        </View>
      </View>

      <TextInput
        value={search}
        onChangeText={onSearchChange}
        placeholder="Search by duke"
        placeholderTextColor={theme.colors.textMuted}
        style={styles.searchInput}
        autoCapitalize="none"
        autoCorrect={false}
      />

      {summary ? (
        <View style={styles.summaryBox}>
          <Text style={styles.summaryTitle}>Top Win Rate</Text>
          <Text style={styles.summaryDuke} numberOfLines={1}>
            {summary.duke_name}
          </Text>
          <Text style={styles.summaryText}>{pct(summary.win_percentage)} WR</Text>
        </View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  heroCard: {
    backgroundColor: theme.colors.surfaceAlt,
    borderRadius: 18,
    padding: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: theme.colors.border,
    ...theme.shadow.card,
  },

  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 10,
    gap: 10,
  },

  copyWrap: {
    flex: 1,
  },

  kicker: {
    color: theme.colors.primaryLight,
    fontSize: 10,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 4,
  },

  title: {
    color: theme.colors.text,
    fontSize: 24,
    fontWeight: '900',
  },

  topBadge: {
    minWidth: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.surfaceRaised,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },

  topBadgeText: {
    color: theme.colors.accent,
    fontSize: 14,
    fontWeight: '900',
  },

  searchInput: {
    backgroundColor: theme.colors.surfaceRaised,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: theme.colors.border,
    color: theme.colors.text,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 10,
  },

  summaryBox: {
    backgroundColor: theme.colors.surfaceRaised,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: theme.colors.borderSoft ?? theme.colors.border,
    padding: 10,
  },

  summaryTitle: {
    color: theme.colors.textMuted,
    fontSize: 10,
    fontWeight: '900',
    textTransform: 'uppercase',
    marginBottom: 4,
  },

  summaryDuke: {
    color: theme.colors.text,
    fontSize: 17,
    fontWeight: '900',
    marginBottom: 2,
  },

  summaryText: {
    color: theme.colors.accent,
    fontSize: 12,
    fontWeight: '900',
  },
})

import { Image, StyleSheet, Text, View } from 'react-native'

import { theme } from '../constants/theme'
import { cardImages } from '../data/cardImages'
import type { ResolvedDukeStatsRow } from '../lib/duke-stats-data'

function pct(value: number | null | undefined) {
  return `${Number(value ?? 0).toFixed(1)}%`
}

type DukeLeaderboardSectionProps = {
  rows: ResolvedDukeStatsRow[]
  loading: boolean
}

export default function DukeLeaderboardSection({
  rows,
  loading,
}: DukeLeaderboardSectionProps) {
  if (loading) {
    return (
      <View style={styles.emptyCard}>
        <Text style={styles.emptyTitle}>Loading stats...</Text>
        <Text style={styles.emptyText}>Building duke analytics from locked sessions.</Text>
      </View>
    )
  }

  if (rows.length === 0) {
    return (
      <View style={styles.emptyCard}>
        <Text style={styles.emptyTitle}>No matching dukes</Text>
        <Text style={styles.emptyText}>Try a different search.</Text>
      </View>
    )
  }

  return (
    <>
      {rows.map((row, index) => (
        <View key={row.duke_slug} style={styles.card}>
          <View style={styles.cardHeader}>
            <Text style={styles.rankLabel}>#{index + 1}</Text>
            <View style={styles.winBadge}>
              <Text style={styles.winBadgeText}>{pct(row.win_percentage)} WR</Text>
            </View>
          </View>

          <View style={styles.playerCardTop}>
            <View style={styles.imageWrap}>
              {cardImages[row.duke_slug] ? (
                <Image
                  source={cardImages[row.duke_slug]}
                  style={styles.dukeImage}
                  resizeMode="cover"
                />
              ) : (
                <View style={styles.imageFallback}>
                  <Text style={styles.imageFallbackText}>No Image</Text>
                </View>
              )}
            </View>

            <View style={styles.headerMeta}>
              <Text style={styles.dukeName} numberOfLines={2}>
                {row.duke_name}
              </Text>
              <Text style={styles.subMeta}>{row.games_played} games</Text>
              <Text style={styles.subMeta}>Best {row.best_score}</Text>
            </View>
          </View>

          <View style={styles.statGrid}>
            <View style={styles.statBox}>
              <Text style={styles.statValue}>{Number(row.avg_score).toFixed(1)}</Text>
              <Text style={styles.statLabel}>AVG</Text>
            </View>

            <View style={styles.statBox}>
              <Text style={styles.statValue}>
                {Number(row.avg_score_per_player).toFixed(1)}
              </Text>
              <Text style={styles.statLabel}>AVG/PLYR</Text>
            </View>

            <View style={styles.statBox}>
              <Text style={styles.statValue}>{pct(row.second_percentage)}</Text>
              <Text style={styles.statLabel}>2ND</Text>
            </View>

            <View style={styles.statBox}>
              <Text style={styles.statValue}>{pct(row.third_percentage)}</Text>
              <Text style={styles.statLabel}>3RD</Text>
            </View>
          </View>

          <View style={styles.detailRow}>
            <View style={styles.detailMini}>
              <Text style={styles.detailTitle}>Most Wins</Text>
              <Text style={styles.detailValue} numberOfLines={1}>
                {row.most_wins_player_name}
              </Text>
              <Text style={styles.detailSub}>Wins: {row.wins_with_duke ?? 0}</Text>
            </View>

            <View style={styles.detailMini}>
              <Text style={styles.detailTitle}>Best Average</Text>
              <Text style={styles.detailValue} numberOfLines={1}>
                {row.best_avg_player_name}
              </Text>
              <Text style={styles.detailSub}>
                Avg: {Number(row.avg_with_duke ?? 0).toFixed(2)}
              </Text>
            </View>
          </View>
        </View>
      ))}
    </>
  )
}

const styles = StyleSheet.create({
  emptyCard: {
    backgroundColor: theme.colors.surfaceAlt,
    borderRadius: 18,
    padding: 20,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: 'center',
  },

  emptyTitle: {
    color: theme.colors.text,
    fontSize: 20,
    fontWeight: '900',
    marginBottom: 6,
  },

  emptyText: {
    color: theme.colors.textSecondary,
    textAlign: 'center',
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '700',
  },

  card: {
    backgroundColor: theme.colors.surfaceAlt,
    borderRadius: 18,
    padding: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
    marginBottom: 10,
    ...theme.shadow.card,
  },

  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },

  rankLabel: {
    color: theme.colors.textMuted,
    fontSize: 10,
    fontWeight: '900',
  },

  winBadge: {
    backgroundColor: 'rgba(231, 199, 104, 0.14)',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E7C768',
    paddingHorizontal: 10,
    paddingVertical: 5,
  },

  winBadgeText: {
    color: '#E7C768',
    fontSize: 11,
    fontWeight: '900',
  },

  playerCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },

  imageWrap: {
    width: 70,
    height: 70,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: theme.colors.backgroundAlt,
    borderWidth: 1,
    borderColor: theme.colors.border,
    marginRight: 10,
  },

  dukeImage: {
    width: '100%',
    height: '100%',
  },

  imageFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 6,
  },

  imageFallbackText: {
    color: theme.colors.textMuted,
    fontSize: 10,
    fontWeight: '800',
    textAlign: 'center',
  },

  headerMeta: {
    flex: 1,
    minWidth: 0,
  },

  dukeName: {
    color: theme.colors.text,
    fontSize: 18,
    fontWeight: '900',
    marginBottom: 4,
  },

  subMeta: {
    color: theme.colors.textSecondary,
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 2,
  },

  statGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 6,
    marginBottom: 8,
  },

  statBox: {
    width: '48.5%',
    backgroundColor: theme.colors.surfaceRaised,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingVertical: 9,
    paddingHorizontal: 8,
    alignItems: 'center',
  },

  statValue: {
    color: theme.colors.text,
    fontSize: 16,
    fontWeight: '900',
    marginBottom: 2,
  },

  statLabel: {
    color: theme.colors.textMuted,
    fontSize: 9,
    fontWeight: '900',
  },

  detailRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 2,
  },

  detailMini: {
    flex: 1,
    backgroundColor: theme.colors.surfaceRaised,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 10,
  },

  detailTitle: {
    color: theme.colors.textMuted,
    fontSize: 10,
    fontWeight: '900',
    textTransform: 'uppercase',
    marginBottom: 4,
  },

  detailValue: {
    color: theme.colors.text,
    fontSize: 13,
    fontWeight: '900',
    marginBottom: 3,
  },

  detailSub: {
    color: theme.colors.textSecondary,
    fontSize: 11,
    fontWeight: '700',
  },
})

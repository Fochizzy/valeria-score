import { Image, StyleSheet, Text, View } from 'react-native'

import { theme } from '../constants/theme'
import { cardImages } from '../data/cardImages'
import { formatDukeName } from '../lib/duke-names'
import type {
  PlayerAggregate,
  PlayerDukeAggregate,
} from '../lib/player-stats-aggregates'

type PlayerStatsSelectedCardProps = {
  player: PlayerAggregate | null
  playerDukeStats: PlayerDukeAggregate[]
}

export function PlayerStatsSelectedCard({
  player,
  playerDukeStats,
}: PlayerStatsSelectedCardProps) {
  if (!player) {
    return null
  }

  return (
    <View style={styles.sectionCard}>
      <View style={styles.selectedHeader}>
        <View>
          <Text style={styles.sectionTitle}>{player.player_name}</Text>
          <Text style={styles.selectedSub}>
            {player.public_player_id ?? 'No Player ID'} -{' '}
            {player.player_type === 'guest' ? 'Guest' : 'User'}
          </Text>
        </View>

        <View style={styles.summaryPill}>
          <Text style={styles.summaryPillValue}>{player.games_played}</Text>
          <Text style={styles.summaryPillLabel}>Games</Text>
        </View>
      </View>

      {playerDukeStats.length === 0 ? (
        <Text style={styles.emptyText}>No duke stats for current filter.</Text>
      ) : (
        playerDukeStats.map((row) => (
          <View key={row.duke_slug} style={styles.dukeCard}>
            <View style={styles.dukeCardLeft}>
              <View style={styles.dukeThumbWrap}>
                {cardImages[row.duke_slug] ? (
                  <Image
                    source={cardImages[row.duke_slug]}
                    style={styles.dukeThumb}
                    resizeMode="cover"
                  />
                ) : (
                  <View style={styles.dukeThumbFallback}>
                    <Text style={styles.dukeThumbFallbackText}>No Image</Text>
                  </View>
                )}
              </View>

              <View style={styles.dukeCardMeta}>
                <Text style={styles.dukeStatName}>{formatDukeName(row.duke_slug)}</Text>
                <Text style={styles.dukeStatSub}>
                  {row.games_played} games - {row.wins} wins - Avg finish {row.avg_finish.toFixed(2)}
                </Text>
              </View>
            </View>

            <View style={styles.dukeCardRight}>
              <Text style={styles.dukeStatValue}>{row.avg_score.toFixed(1)}</Text>
              <Text style={styles.dukeStatLabel}>Avg Score</Text>
            </View>
          </View>
        ))
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  sectionCard: {
    backgroundColor: theme.colors.surfaceAlt,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 12,
    marginBottom: 12,
    ...theme.shadow.card,
  },

  sectionTitle: {
    color: theme.colors.text,
    fontSize: 17,
    fontWeight: '900',
  },

  selectedHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
    gap: 12,
  },

  selectedSub: {
    color: theme.colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
    marginTop: 2,
  },

  summaryPill: {
    backgroundColor: theme.colors.surfaceRaised,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 8,
    alignItems: 'center',
  },

  summaryPillValue: {
    color: theme.colors.text,
    fontSize: 16,
    fontWeight: '900',
  },

  summaryPillLabel: {
    color: theme.colors.textMuted,
    fontSize: 10,
    fontWeight: '800',
  },

  emptyText: {
    color: theme.colors.textMuted,
    fontSize: 13,
    fontWeight: '700',
  },

  dukeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: theme.colors.surfaceRaised,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 10,
    marginBottom: 8,
  },

  dukeCardLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    minWidth: 0,
    marginRight: 10,
  },

  dukeThumbWrap: {
    width: 52,
    height: 52,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: theme.colors.backgroundAlt,
    borderWidth: 1,
    borderColor: theme.colors.border,
    marginRight: 10,
  },

  dukeThumb: {
    width: '100%',
    height: '100%',
  },

  dukeThumbFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 4,
  },

  dukeThumbFallbackText: {
    color: theme.colors.textMuted,
    fontSize: 8,
    fontWeight: '800',
    textAlign: 'center',
  },

  dukeCardMeta: {
    flex: 1,
    minWidth: 0,
  },

  dukeStatName: {
    color: theme.colors.text,
    fontSize: 14,
    fontWeight: '900',
    marginBottom: 2,
  },

  dukeStatSub: {
    color: theme.colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
  },

  dukeCardRight: {
    alignItems: 'flex-end',
  },

  dukeStatValue: {
    color: theme.colors.text,
    fontSize: 18,
    fontWeight: '900',
  },

  dukeStatLabel: {
    color: theme.colors.textMuted,
    fontSize: 10,
    fontWeight: '800',
  },
})

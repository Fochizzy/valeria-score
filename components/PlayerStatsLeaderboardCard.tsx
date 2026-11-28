import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native'

import { theme } from '../constants/theme'
import type { PlayerAggregate } from '../lib/player-stats-aggregates'

type PlayerStatsLeaderboardCardProps = {
  leaderboard: PlayerAggregate[]
  loading: boolean
  selectedPlayerKey: string | null
  onSelect: (playerKey: string) => void
}

export function PlayerStatsLeaderboardCard({
  leaderboard,
  loading,
  selectedPlayerKey,
  onSelect,
}: PlayerStatsLeaderboardCardProps) {
  return (
    <View style={styles.sectionCard}>
      <View style={styles.sectionTitleRow}>
        <Text style={styles.sectionTitle}>Leaderboard</Text>
        <Text style={styles.sectionCount}>{leaderboard.length}</Text>
      </View>

      {loading ? (
        <View style={styles.loadingCard}>
          <ActivityIndicator color={theme.colors.accent} />
          <Text style={styles.loadingText}>Loading leaderboard...</Text>
        </View>
      ) : leaderboard.length === 0 ? (
        <Text style={styles.emptyText}>No players found.</Text>
      ) : (
        leaderboard.map((player, index) => (
          <Pressable
            key={player.player_key}
            style={[
              styles.playerRow,
              selectedPlayerKey === player.player_key && styles.playerRowSelected,
            ]}
            onPress={() => onSelect(player.player_key)}
          >
            <View style={styles.leftCluster}>
              <View style={styles.playerRank}>
                <Text style={styles.playerRankText}>{index + 1}</Text>
              </View>

              <View style={styles.playerMeta}>
                <Text style={styles.playerName} numberOfLines={1}>
                  {player.player_name}
                </Text>
                <View style={styles.playerMetaRow}>
                  <Text style={styles.playerId} numberOfLines={1}>
                    {player.public_player_id ?? 'No Player ID'}
                  </Text>
                  <View
                    style={[
                      styles.typePill,
                      player.player_type === 'guest' ? styles.typePillGuest : styles.typePillUser,
                    ]}
                  >
                    <Text
                      style={[
                        styles.typePillText,
                        player.player_type === 'guest'
                          ? styles.typePillGuestText
                          : styles.typePillUserText,
                      ]}
                    >
                      {player.player_type === 'guest' ? 'Guest' : 'User'}
                    </Text>
                  </View>
                </View>
              </View>
            </View>

            <View style={styles.rightStats}>
              <View style={styles.miniStat}>
                <Text style={styles.miniStatValue}>{player.wins}</Text>
                <Text style={styles.miniStatLabel}>W</Text>
              </View>

              <View style={styles.miniStat}>
                <Text style={styles.miniStatValue}>{player.games_played}</Text>
                <Text style={styles.miniStatLabel}>G</Text>
              </View>

              <View style={styles.miniStat}>
                <Text style={styles.miniStatValue}>{player.avg_score.toFixed(1)}</Text>
                <Text style={styles.miniStatLabel}>AVG</Text>
              </View>
            </View>
          </Pressable>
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

  sectionTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },

  sectionTitle: {
    color: theme.colors.text,
    fontSize: 17,
    fontWeight: '900',
  },

  sectionCount: {
    color: theme.colors.accent,
    fontSize: 13,
    fontWeight: '900',
  },

  loadingCard: {
    paddingVertical: 20,
    alignItems: 'center',
  },

  loadingText: {
    color: theme.colors.textSecondary,
    fontSize: 13,
    fontWeight: '700',
    marginTop: 8,
  },

  emptyText: {
    color: theme.colors.textMuted,
    fontSize: 13,
    fontWeight: '700',
  },

  playerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: theme.colors.surfaceRaised,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: 10,
    paddingVertical: 10,
    marginBottom: 8,
  },

  playerRowSelected: {
    borderColor: theme.colors.accent,
    ...theme.shadow.glow,
  },

  leftCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    minWidth: 0,
    marginRight: 8,
  },

  playerRank: {
    width: 32,
    height: 32,
    borderRadius: 999,
    backgroundColor: theme.colors.backgroundAlt,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },

  playerRankText: {
    color: theme.colors.text,
    fontSize: 12,
    fontWeight: '900',
  },

  playerMeta: {
    flex: 1,
    minWidth: 0,
  },

  playerName: {
    color: theme.colors.text,
    fontSize: 15,
    fontWeight: '900',
    marginBottom: 2,
  },

  playerMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },

  playerId: {
    color: theme.colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
    flexShrink: 1,
  },

  typePill: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },

  typePillUser: {
    backgroundColor: 'rgba(89,183,255,0.16)',
    borderWidth: 1,
    borderColor: '#59B7FF',
  },

  typePillGuest: {
    backgroundColor: 'rgba(231,199,104,0.16)',
    borderWidth: 1,
    borderColor: '#E7C768',
  },

  typePillText: {
    fontSize: 10,
    fontWeight: '900',
  },

  typePillUserText: {
    color: '#59B7FF',
  },

  typePillGuestText: {
    color: '#E7C768',
  },

  rightStats: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },

  miniStat: {
    minWidth: 48,
    alignItems: 'center',
  },

  miniStatValue: {
    color: theme.colors.text,
    fontSize: 16,
    fontWeight: '900',
  },

  miniStatLabel: {
    color: theme.colors.textMuted,
    fontSize: 10,
    fontWeight: '800',
  },
})

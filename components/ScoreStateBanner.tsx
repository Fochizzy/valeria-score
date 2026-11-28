import { Pressable, StyleSheet, Text, View } from 'react-native'

import { theme } from '../constants/theme'

type ScoreStateBannerProps = {
  showLoadingCard: boolean
  showLockedCard: boolean
  lastSavedAt: string
  onViewResults: () => void
}

export function ScoreStateBanner({
  showLoadingCard,
  showLockedCard,
  lastSavedAt,
  onViewResults,
}: ScoreStateBannerProps) {
  if (showLoadingCard) {
    return (
      <View style={styles.statusCard}>
        <Text style={styles.statusTitle}>Loading saved score...</Text>
        <Text style={styles.statusText}>
          Checking whether this player already submitted a score.
        </Text>
      </View>
    )
  }

  if (!showLockedCard) {
    return null
  }

  return (
    <View style={styles.lockCard}>
      <View style={styles.lockHeader}>
        <View>
          <Text style={styles.lockTitle}>Game finished</Text>
          {lastSavedAt ? (
            <Text style={styles.lockMeta}>Last saved: {new Date(lastSavedAt).toLocaleString()}</Text>
          ) : null}
        </View>

        <View style={styles.lockChip}>
          <Text style={styles.lockChipText}>Locked</Text>
        </View>
      </View>

      <View style={styles.lockButtons}>
        <Pressable
          style={({ pressed }) => [
            styles.primaryInlineButton,
            pressed && styles.buttonPressed,
          ]}
          onPress={onViewResults}
        >
          <Text style={styles.primaryInlineButtonText}>View Results</Text>
        </Pressable>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  statusCard: {
    backgroundColor: theme.colors.surfaceAlt,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 14,
    marginBottom: 12,
  },

  statusTitle: {
    color: theme.colors.text,
    fontSize: 15,
    fontWeight: '800',
    marginBottom: 4,
  },

  statusText: {
    color: theme.colors.textMuted ?? '#B8A8D4',
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 17,
  },

  lockCard: {
    backgroundColor: theme.colors.surfaceAlt,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: theme.colors.accent,
    padding: 14,
    marginBottom: 12,
    ...theme.shadow.card,
  },

  lockHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    alignItems: 'flex-start',
  },

  lockTitle: {
    color: theme.colors.text,
    fontSize: 17,
    fontWeight: '900',
    marginBottom: 4,
  },

  lockMeta: {
    color: theme.colors.textMuted ?? '#AA9FC8',
    fontSize: 11,
    fontWeight: '700',
  },

  lockChip: {
    backgroundColor: 'rgba(220, 203, 255, 0.12)',
    borderWidth: 1,
    borderColor: theme.colors.accent,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },

  lockChipText: {
    color: theme.colors.accent,
    fontSize: 11,
    fontWeight: '700',
  },

  lockButtons: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
  },

  primaryInlineButton: {
    flex: 1,
    backgroundColor: theme.colors.accent,
    borderRadius: 16,
    paddingVertical: 12,
    ...theme.shadow.glow,
  },

  primaryInlineButtonText: {
    color: theme.colors.background,
    fontSize: 13,
    fontWeight: '900',
    textAlign: 'center',
  },

  buttonPressed: {
    transform: [{ scale: 0.98 }],
    opacity: 0.92,
  },
})

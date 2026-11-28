import { Pressable, StyleSheet, Text, View } from 'react-native'

import { theme } from '../constants/theme'
import { ScoreTotal } from './ScoreTotal'

type ScoreSavePanelProps = {
  total: number
  subtitle: string
  showSaveButton: boolean
  showLockedSummary: boolean
  saveButtonLabel: string
  saveButtonDisabled: boolean
  onSave: () => void
}

export function ScoreSavePanel({
  total,
  subtitle,
  showSaveButton,
  showLockedSummary,
  saveButtonLabel,
  saveButtonDisabled,
  onSave,
}: ScoreSavePanelProps) {
  return (
    <View style={styles.totalShell}>
      <ScoreTotal
        total={total}
        subtitle={subtitle}
      />

      {showSaveButton ? (
        <Pressable
          style={({ pressed }) => [
            styles.calculateButton,
            pressed && styles.buttonPressed,
            saveButtonDisabled && styles.buttonDisabled,
          ]}
          onPress={onSave}
          disabled={saveButtonDisabled}
        >
          <Text style={styles.calculateButtonText}>{saveButtonLabel}</Text>
        </Pressable>
      ) : showLockedSummary ? (
        <View style={styles.lockedSummary}>
          <Text style={styles.lockedSummaryText}>
            This score is locked because the game has been finished.
          </Text>
        </View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  totalShell: {
    backgroundColor: theme.colors.surfaceAlt,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: theme.colors.borderAccent ?? theme.colors.border,
    padding: 12,
    marginBottom: 12,
    ...theme.shadow.card,
  },

  calculateButton: {
    marginTop: 12,
    backgroundColor: theme.colors.accent,
    borderRadius: 18,
    paddingVertical: 15,
    ...theme.shadow.glow,
  },

  calculateButtonText: {
    color: theme.colors.background,
    fontSize: 15,
    fontWeight: '900',
    textAlign: 'center',
  },

  buttonPressed: {
    transform: [{ scale: 0.98 }],
    opacity: 0.92,
  },

  buttonDisabled: {
    opacity: 0.5,
  },

  lockedSummary: {
    marginTop: 10,
  },

  lockedSummaryText: {
    color: theme.colors.textMuted ?? '#B8A8D4',
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },
})

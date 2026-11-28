import { Pressable, StyleSheet, Text, View } from 'react-native'

import { theme } from '../constants/theme'

type ScoreFooterActionsProps = {
  onClear: () => void
  onBack: () => void
}

export function ScoreFooterActions({
  onClear,
  onBack,
}: ScoreFooterActionsProps) {
  return (
    <View style={styles.footerButtons}>
      <Pressable
        style={({ pressed }) => [styles.footerGhostButton, pressed && styles.buttonPressed]}
        onPress={onClear}
      >
        <Text style={styles.footerGhostButtonText}>Clear</Text>
      </Pressable>

      <Pressable
        style={({ pressed }) => [styles.footerGhostButton, pressed && styles.buttonPressed]}
        onPress={onBack}
      >
        <Text style={styles.footerGhostButtonText}>Back</Text>
      </Pressable>
    </View>
  )
}

const styles = StyleSheet.create({
  footerButtons: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 4,
  },

  footerGhostButton: {
    flex: 1,
    backgroundColor: theme.colors.surfaceRaised,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },

  footerGhostButtonText: {
    color: theme.colors.textSecondary ?? theme.colors.text,
    fontSize: 13,
    fontWeight: '900',
  },

  buttonPressed: {
    transform: [{ scale: 0.98 }],
    opacity: 0.92,
  },
})

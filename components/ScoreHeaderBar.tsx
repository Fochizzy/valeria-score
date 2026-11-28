import { StyleSheet, Text, View } from 'react-native'

import { theme } from '../constants/theme'

type ScoreHeaderBarProps = {
  isGuestMode: boolean
  guestName: string
  joinCode: string
}

export function ScoreHeaderBar({
  isGuestMode,
  guestName,
  joinCode,
}: ScoreHeaderBarProps) {
  return (
    <View style={styles.topBar}>
      <View style={styles.headerCompact}>
        <Text style={styles.pageTitle}>{isGuestMode ? 'Guest Score' : 'Score'}</Text>
        <Text style={styles.pageSubtitle}>
          {isGuestMode && guestName ? guestName : 'Choose duke, enter values, then save'}
        </Text>
      </View>

      {joinCode ? (
        <View style={styles.joinPill}>
          <Text style={styles.joinPillLabel}>Code</Text>
          <Text style={styles.joinPillValue}>{joinCode}</Text>
        </View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 8,
    marginBottom: 12,
  },

  headerCompact: {
    flex: 1,
    backgroundColor: theme.colors.surfaceAlt,
    borderRadius: theme.radius.xl ?? theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: 14,
    paddingVertical: 12,
    ...theme.shadow.card,
  },

  pageTitle: {
    color: theme.colors.text,
    fontSize: 24,
    fontWeight: '900',
    marginBottom: 2,
  },

  pageSubtitle: {
    color: theme.colors.textMuted ?? '#B8A8D4',
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
  },

  joinPill: {
    minWidth: 100,
    backgroundColor: theme.colors.surfaceAlt,
    borderRadius: theme.radius.xl ?? theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.colors.accent,
    paddingHorizontal: 10,
    paddingVertical: 10,
    justifyContent: 'center',
    ...theme.shadow.card,
  },

  joinPillLabel: {
    color: theme.colors.textMuted ?? '#A99BC8',
    fontSize: 10,
    fontWeight: '700',
    marginBottom: 2,
  },

  joinPillValue: {
    color: theme.colors.text,
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: 1,
  },
})

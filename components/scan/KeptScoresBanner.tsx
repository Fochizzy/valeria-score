import { useEffect } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { theme } from '../../constants/theme'
import { useIsOnline } from '../../lib/connectivity'
import { describeOutboxEntry } from '../../lib/score-delivery'
import { scoreOutbox, startScoreOutbox, useKeptScores } from '../../lib/score-outbox-client'

/**
 * Scores saved on this phone that the table does not have yet. Mounted once
 * for the whole app, so it also restarts sending when the app opens.
 */
export default function KeptScoresBanner() {
  const online = useIsOnline()
  const entries = useKeptScores()

  useEffect(() => startScoreOutbox(), [])

  // A first try that is still running is an ordinary save, not news.
  const visible = entries.filter((entry) => entry.blocked || entry.attempts > 0 || !online)

  return (
    <>
      {visible.map((entry) => {
        const copy = describeOutboxEntry(entry)
        return (
          <View key={entry.seatKey} style={styles.banner} accessibilityRole="alert">
            <View style={styles.text}>
              <Text style={[styles.title, entry.blocked && styles.titleBlocked]}>{copy.title}</Text>
              <Text style={styles.body}>{copy.body}</Text>
            </View>
            <View style={styles.actions}>
              {copy.retryLabel && (entry.blocked || online) ? (
                <Pressable
                  accessibilityRole="button"
                  style={styles.action}
                  onPress={() =>
                    void (entry.blocked ? scoreOutbox.retry(entry.seatKey) : scoreOutbox.wake())
                  }
                >
                  <Text style={styles.actionText}>{copy.retryLabel}</Text>
                </Pressable>
              ) : null}
              {copy.discardLabel ? (
                <Pressable
                  accessibilityRole="button"
                  style={styles.action}
                  onPress={() => void scoreOutbox.discard(entry.seatKey)}
                >
                  <Text style={styles.actionText}>{copy.discardLabel}</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        )
      })}
    </>
  )
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 12,
    backgroundColor: theme.colors.surfaceRaised,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.borderSoft,
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: 4,
  },
  text: { flex: 1, minWidth: 200, paddingVertical: 4 },
  title: { color: theme.colors.gold, fontSize: 13, fontWeight: '900' },
  titleBlocked: { color: theme.colors.error },
  body: { color: theme.colors.textSecondary, fontSize: 13, marginTop: 2 },
  actions: { flexDirection: 'row', gap: 12 },
  action: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  actionText: {
    color: theme.colors.accent,
    fontSize: 14,
    fontWeight: '800',
    textDecorationLine: 'underline',
  },
})

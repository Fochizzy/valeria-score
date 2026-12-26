import { Image, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import { theme } from '../constants/theme'

const wordmark = require('../assets/valeria_wordmark.png')

export default function DukeLogoBanner({ style }: { style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.banner, style]}>
      <View pointerEvents="none" style={styles.insetBorder} />
      <View pointerEvents="none" style={styles.rule}>
        <View style={styles.diamond} />
      </View>
      <Image
        source={wordmark}
        style={styles.wordmark}
        resizeMode="contain"
        accessible
        accessibilityLabel="Valeria"
      />
      <View pointerEvents="none" style={styles.rule}>
        <View style={styles.diamond} />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  banner: {
    width: '100%',
    maxWidth: 460,
    height: 72,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: theme.spacing.md,
    paddingHorizontal: theme.spacing.xl,
    backgroundColor: '#2B1937',
    borderColor: '#73536F',
    borderRadius: theme.radius.md,
    borderWidth: 1,
  },

  insetBorder: {
    position: 'absolute',
    top: 4,
    right: 4,
    bottom: 4,
    left: 4,
    borderColor: 'rgba(244, 200, 92, 0.19)',
    borderRadius: theme.radius.sm,
    borderWidth: 1,
  },

  wordmark: {
    width: '64%',
    maxWidth: 172,
    height: 60,
  },

  rule: {
    flex: 1,
    height: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(244, 200, 92, 0.35)',
  },

  diamond: {
    height: 5,
    width: 5,
    backgroundColor: theme.colors.gold,
    opacity: 0.7,
    transform: [{ rotate: '45deg' }],
  },
})

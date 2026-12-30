import { Image, StyleSheet, Text, View } from 'react-native'
import { theme } from '../constants/theme'

const logo = require('../assets/valeria_logo.png')

// Presentational only: logo, title, subtitle. Navigation lives elsewhere —
// BottomNav on the routes that show it, and an explicit in-page control on the
// ones that don't (see victory and game-recap).
type Props = {
  title?: string
  subtitle?: string
  compact?: boolean
  showLogo?: boolean
}

export default function ValeriaHeader({ title, subtitle, compact = false, showLogo }: Props) {
  const shouldShowLogo = showLogo ?? !compact

  return (
    <View style={[styles.wrap, compact && styles.wrapCompact]}>
      {shouldShowLogo ? (
        <View style={styles.logoWrap}>
          <Image
            source={logo}
            style={[styles.logo, compact && styles.logoCompact]}
            resizeMode="contain"
          />
        </View>
      ) : null}

      {title || subtitle ? (
        <View style={styles.copyWrap}>
          {title ? (
            <Text style={[styles.title, compact && styles.titleCompact]}>{title}</Text>
          ) : null}
          {subtitle ? (
            <Text style={[styles.subtitle, compact && styles.subtitleCompact]}>
              {subtitle}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: {
    marginBottom: theme.spacing.md,
  },

  wrapCompact: {
    marginBottom: theme.spacing.sm,
  },

  logoWrap: {
    alignSelf: 'center',
    marginBottom: 8,
  },

  logo: {
    width: 200,
    height: 60,
  },

  logoCompact: {
    width: 140,
    height: 40,
  },

  copyWrap: {
    paddingHorizontal: 4,
  },

  title: {
    color: theme.colors.text,
    fontFamily: theme.fonts.display,
    fontSize: 24,
    fontWeight: '900',
    marginBottom: 2,
  },

  titleCompact: {
    fontSize: 22,
  },

  subtitle: {
    color: theme.colors.textSecondary,
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 18,
  },

  subtitleCompact: {
    fontSize: 12,
  },
})

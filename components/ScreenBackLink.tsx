import { Pressable, StyleSheet, Text } from 'react-native'
import { router, type Href } from 'expo-router'
import { MaterialCommunityIcons } from '@expo/vector-icons'
import { theme } from '../constants/theme'
import { performSafeBackNavigation } from '../lib/back-navigation'
import {
  getTrackedPreviousRoute,
  markTrackedBackNavigation,
} from '../lib/route-history'

type Props = {
  onPress?: () => void
  disabled?: boolean
  fallbackHref?: Href
}

/**
 * On-screen "Back" for screens that hide the bottom nav. Without it those
 * screens can only be left with the Android back button or a swipe, and on
 * the web build (or after opening a deep link) not at all.
 */
export default function ScreenBackLink({ onPress, disabled = false, fallbackHref }: Props) {
  const handlePress = () => {
    if (onPress) {
      onPress()
      return
    }

    performSafeBackNavigation({
      canGoBack: router.canGoBack(),
      previousHref: getTrackedPreviousRoute(),
      fallbackHref,
      back: () => router.back(),
      markBackNavigation: markTrackedBackNavigation,
      replace: (href) => router.replace(href),
    })
  }

  return (
    <Pressable
      onPress={handlePress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel="Go back"
      accessibilityState={{ disabled }}
      hitSlop={8}
      style={({ pressed }) => [
        styles.link,
        pressed && styles.pressed,
        disabled && styles.disabled,
      ]}
    >
      <MaterialCommunityIcons
        name="chevron-left"
        size={22}
        color={theme.colors.textSecondary}
      />
      <Text style={styles.text}>Back</Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  link: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    paddingRight: theme.spacing.md,
    marginLeft: -6,
  },

  pressed: {
    opacity: 0.7,
  },

  disabled: {
    opacity: 0.45,
  },

  text: {
    color: theme.colors.textSecondary,
    fontSize: 14,
    fontWeight: '800',
  },
})

import { MaterialCommunityIcons } from '@expo/vector-icons'
import type { ComponentProps } from 'react'
import { Pressable, StyleSheet, Text } from 'react-native'
import { theme } from '../../constants/theme'
import { scoreSheetStyles as sheet } from '../score-sheet-styles'

type Props = {
  label: string
  onPress: () => void
  kind?: 'primary' | 'secondary' | 'save' | 'link'
  icon?: ComponentProps<typeof MaterialCommunityIcons>['name']
  disabled?: boolean
  /** Share the row with other buttons. */
  grow?: boolean
  highlighted?: boolean
}

/** The score sheet's own buttons, at a size for one thumb. */
export default function ScanButton({
  label,
  onPress,
  kind = 'secondary',
  icon,
  disabled = false,
  grow = false,
  highlighted = false,
}: Props) {
  const textStyle =
    kind === 'primary'
      ? sheet.primaryInlineButtonText
      : kind === 'secondary'
        ? sheet.changeDukeButtonText
        : kind === 'save'
          ? sheet.saveCompareButtonText
          : styles.linkText

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        kind === 'primary' && sheet.primaryInlineButton,
        kind === 'secondary' && sheet.changeDukeButton,
        kind === 'save' && sheet.saveCompareButton,
        styles.base,
        (kind === 'primary' || kind === 'save') && styles.primary,
        highlighted && styles.highlighted,
        grow && styles.grow,
        disabled && sheet.buttonDisabled,
        pressed && sheet.buttonPressed,
      ]}
    >
      {icon ? (
        <MaterialCommunityIcons
          name={icon}
          size={20}
          color={StyleSheet.flatten(textStyle).color}
        />
      ) : null}
      <Text style={[textStyle, kind === 'link' ? null : styles.text]}>{label}</Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  base: {
    flexGrow: 0,
    flexShrink: 1,
    flexBasis: 'auto',
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primary: { minHeight: 52, marginTop: 0 },
  grow: { flexGrow: 1, flexBasis: '30%' },
  highlighted: { borderColor: theme.colors.primaryLight, borderWidth: 2 },
  text: { fontSize: 15 },
  linkText: {
    color: theme.colors.textSecondary,
    fontSize: 14,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
})

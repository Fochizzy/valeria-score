import { useEffect, useRef, useState } from 'react'
import { MaterialCommunityIcons } from '@expo/vector-icons'
import {
  Image,
  type ImageSourcePropType,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { theme } from '../../constants/theme'

export type NumberPadItem = {
  key: string
  label: string
  icon: ImageSourcePropType
  /** Null: not entered yet. */
  value: number | null
  /** Read from a photo without certainty. */
  needsCheck?: boolean
}

type Props = {
  /** A short line under the question. */
  note?: string
  items: NumberPadItem[]
  activeKey: string
  onSelectItem: (key: string) => void
  onValue: (key: string, value: number) => void
  /** Shown as a text button on the right, e.g. "None left". */
  shortcut?: { label: string; onPress: () => void } | null
  onClose?: () => void
}

const COLUMNS = 6
/** The last of the 30 buttons opens the digits. */
const QUICK_MAX = 28
const MAX_DIGITS = 4
const QUICK_ROWS = Array.from({ length: 5 }, (_, row) =>
  Array.from({ length: COLUMNS }, (_, column) => row * COLUMNS + column)
)
const DIGIT_ROWS = [
  [1, 2, 3],
  [4, 5, 6],
  [7, 8, 9],
]

/**
 * One tap per number: every value up to 28 has its own button, and entering
 * one moves on to the next. Bigger numbers are typed.
 */
export default function NumberPad({
  note,
  items,
  activeKey,
  onSelectItem,
  onValue,
  shortcut,
  onClose,
}: Props) {
  const active = items.find((item) => item.key === activeKey) ?? items[0]
  // Null: the quick buttons. A string: digits being typed.
  const [typed, setTyped] = useState<string | null>(null)
  const [typedFor, setTypedFor] = useState(active?.key)
  const stripRef = useRef<ScrollView | null>(null)
  const activeIndex = items.findIndex((item) => item.key === active?.key)

  if (typedFor !== active?.key) {
    setTypedFor(active?.key)
    setTyped(null)
  }

  useEffect(() => {
    stripRef.current?.scrollTo({ x: Math.max(0, activeIndex - 1) * 84, animated: true })
  }, [activeIndex])

  function commit(value: number) {
    if (!active) return
    setTyped(null)
    onValue(active.key, value)
  }

  const typeDigit = (digit: number) =>
    setTyped((current) => `${current ?? ''}${digit}`.replace(/^0+(?=\d)/, '').slice(0, MAX_DIGITS))

  // A laptop at the table can type the numbers.
  const keyHandlerRef = useRef<(event: KeyboardEvent) => void>(() => {})
  useEffect(() => {
    keyHandlerRef.current = (event) => {
      const tag = (event.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || event.metaKey || event.ctrlKey) return
      if (/^\d$/.test(event.key)) typeDigit(Number(event.key))
      else if (event.key === 'Backspace') setTyped((current) => current && current.slice(0, -1))
      else if (event.key === 'Enter' && typed) commit(Number(typed))
      else return
      event.preventDefault()
    }
  })
  useEffect(() => {
    if (Platform.OS !== 'web') return
    const listener = (event: KeyboardEvent) => keyHandlerRef.current(event)
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [])

  if (!active) return null

  return (
    <View testID="number-pad">
      <View style={styles.header}>
        <View style={styles.titleWrap}>
          <Text style={styles.title} accessibilityRole="header">
            How many: {active.label}
          </Text>
          {note ? <Text style={styles.note}>{note}</Text> : null}
        </View>
        {shortcut ? (
          <Pressable accessibilityRole="button" style={styles.textButton} onPress={shortcut.onPress}>
            <Text style={styles.textButtonLabel}>{shortcut.label}</Text>
          </Pressable>
        ) : null}
        {onClose ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close number pad"
            style={styles.close}
            onPress={onClose}
          >
            <MaterialCommunityIcons name="chevron-down" size={26} color={theme.colors.text} />
          </Pressable>
        ) : null}
      </View>

      <ScrollView
        ref={stripRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.strip}
      >
        {items.map((item) => {
          const isActive = item.key === active.key
          return (
            <Pressable
              key={item.key}
              accessibilityRole="tab"
              accessibilityLabel={`${item.label}, ${item.value ?? 'not entered'}${item.needsCheck ? ', check this' : ''}`}
              accessibilityState={{ selected: isActive }}
              style={[styles.item, isActive && styles.itemActive]}
              onPress={() => onSelectItem(item.key)}
            >
              <Image source={item.icon} style={styles.itemIcon} resizeMode="contain" resizeMethod="resize" />
              <Text style={[styles.itemValue, item.needsCheck && styles.itemValueCheck]}>
                {isActive && typed !== null ? typed || '–' : item.value ?? '–'}
              </Text>
            </Pressable>
          )
        })}
      </ScrollView>

      {typed === null ? (
        <View style={styles.grid}>
          {QUICK_ROWS.map((row) => (
            <View key={row[0]} style={styles.row}>
              {row.map((value) => (
                <Pressable
                  key={value}
                  accessibilityRole="button"
                  accessibilityLabel={
                    value > QUICK_MAX ? `${active.label}: more` : `${active.label} ${value}`
                  }
                  style={({ pressed }) => [
                    styles.key,
                    active.value === value && styles.keyCurrent,
                    pressed && styles.pressed,
                  ]}
                  onPress={() => (value > QUICK_MAX ? setTyped('') : commit(value))}
                >
                  <Text style={styles.keyText}>{value > QUICK_MAX ? `${value}+` : value}</Text>
                </Pressable>
              ))}
            </View>
          ))}
        </View>
      ) : (
        <View style={styles.grid}>
          {DIGIT_ROWS.map((row) => (
            <View key={row[0]} style={styles.row}>
              {row.map((digit) => (
                <PadKey key={digit} label={String(digit)} onPress={() => typeDigit(digit)} />
              ))}
            </View>
          ))}
          <View style={styles.row}>
            <PadKey
              label="⌫"
              accessibilityLabel={typed ? 'Delete last digit' : 'Back to quick numbers'}
              onPress={() => setTyped(typed ? typed.slice(0, -1) : null)}
            />
            <PadKey label="0" onPress={() => typeDigit(0)} />
            <PadKey
              label="OK"
              accessibilityLabel={`${active.label}: use ${typed || 'typed number'}`}
              primary
              disabled={!typed}
              onPress={() => commit(Number(typed))}
            />
          </View>
        </View>
      )}
    </View>
  )
}

function PadKey({
  label,
  accessibilityLabel,
  primary,
  disabled,
  onPress,
}: {
  label: string
  accessibilityLabel?: string
  primary?: boolean
  disabled?: boolean
  onPress: () => void
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      style={({ pressed }) => [
        styles.key,
        styles.digitKey,
        primary && styles.keyPrimary,
        disabled && styles.keyDisabled,
        pressed && styles.pressed,
      ]}
      onPress={onPress}
    >
      <Text style={styles.keyText}>{label}</Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 8 },
  titleWrap: { flex: 1 },
  title: { color: theme.colors.text, fontSize: 16, fontWeight: '900' },
  note: { color: theme.colors.textSecondary, fontSize: 12, fontWeight: '700' },
  textButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
  textButtonLabel: {
    color: theme.colors.accent,
    fontSize: 14,
    fontWeight: '800',
    textDecorationLine: 'underline',
  },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  strip: { gap: 6, paddingBottom: 6 },
  item: {
    minWidth: 78,
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 8,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.backgroundAlt,
  },
  itemActive: { borderColor: theme.colors.primaryLight, borderWidth: 2 },
  itemIcon: { width: 24, height: 24 },
  itemValue: { color: theme.colors.text, fontSize: 17, fontWeight: '900' },
  itemValueCheck: { color: theme.colors.gold },
  grid: { gap: 6 },
  row: { flexDirection: 'row', gap: 6 },
  key: {
    flex: 1,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surfaceRaised,
  },
  digitKey: { height: 50 },
  keyCurrent: { borderColor: theme.colors.primaryLight, borderWidth: 2 },
  keyPrimary: { backgroundColor: theme.colors.primaryDark },
  keyDisabled: { opacity: 0.45 },
  keyText: { color: theme.colors.text, fontSize: 18, fontWeight: '900' },
  pressed: { opacity: 0.75, transform: [{ scale: 0.96 }] },
})

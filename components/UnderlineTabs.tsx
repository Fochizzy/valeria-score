import { Pressable, StyleSheet, Text, View } from 'react-native'

import { theme } from '../constants/theme'
import { tabRows } from '../lib/tab-rows'

type Tab<Key extends string> = {
  key: Key
  label: string
  accessibilityLabel?: string
  badge?: number | string
}

type Props<Key extends string> = {
  segments: readonly Tab<Key>[]
  activeKey: Key
  onChange: (key: Key) => void
}

export default function UnderlineTabs<Key extends string>({
  segments,
  activeKey,
  onChange,
}: Props<Key>) {
  return (
    <View accessibilityRole="tablist" style={styles.menu}>
      {tabRows(segments).map((row) => (
        <View key={row[0].key} style={styles.row}>
          {row.map(({ key, label, accessibilityLabel, badge }) => {
            const selected = key === activeKey

            return (
              <Pressable
                key={key}
                accessibilityRole="tab"
                accessibilityLabel={accessibilityLabel}
                accessibilityState={{ selected }}
                onPress={() => onChange(key)}
                style={({ pressed }) => [
                  styles.tab,
                  selected && styles.selected,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={[styles.label, selected && styles.selectedLabel]}>
                  {label}
                  {badge !== undefined ? <Text style={styles.count}>  {badge}</Text> : null}
                </Text>
              </Pressable>
            )
          })}
        </View>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  menu: {
    marginBottom: 12,
    alignSelf: 'stretch',
  },
  row: {
    flexDirection: 'row',
    gap: 8,
  },
  tab: {
    flex: 1,
    minWidth: 0,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 4,
    borderBottomWidth: 2,
    borderBottomColor: theme.colors.border,
  },
  selected: {
    borderBottomColor: theme.colors.primaryLight,
  },
  pressed: {
    backgroundColor: theme.colors.border,
  },
  label: {
    width: '100%',
    textAlign: 'center',
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.textSecondary,
  },
  selectedLabel: {
    color: theme.colors.text,
    fontWeight: '800',
  },
  count: {
    fontSize: 12,
    color: theme.colors.primaryLight,
    fontWeight: '700',
  },
})

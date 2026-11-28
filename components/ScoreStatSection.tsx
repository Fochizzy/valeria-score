import { StyleSheet, Text, View } from 'react-native'

import { theme } from '../constants/theme'
import type { StatKey } from '../data/cards'
import type { StatMetaItem } from '../data/statMeta'
import { getRuleText, type ScoreInputs } from '../lib/scoring'
import { getScoreSectionAccent, type ScoreSectionTitle } from '../lib/score-section-state'
import { ScoreRow } from './ScoreRow'

type Props = {
  title: ScoreSectionTitle
  items: StatMetaItem[]
  multipliers: Record<StatKey, number>
  inputs: ScoreInputs
  onChange: (key: StatKey, value: number) => void
  disabled?: boolean
}

export function ScoreStatSection({
  title,
  items,
  multipliers,
  inputs,
  onChange,
  disabled = false,
}: Props) {
  if (!items.length) return null

  const accent = getScoreSectionAccent(title)

  return (
    <View
      style={[
        styles.sectionCard,
        {
          borderColor: accent.borderColor,
          shadowColor: accent.glow,
        },
      ]}
    >
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>{title}</Text>
        <View
          style={[
            styles.sectionBadge,
            {
              backgroundColor: accent.pillBg,
              borderColor: accent.borderColor,
            },
          ]}
        >
          <Text style={styles.sectionBadgeText}>{items.length}</Text>
        </View>
      </View>

      <View style={styles.sectionRows}>
        {items.map((stat) => (
          <ScoreRow
            key={stat.key}
            label={stat.label}
            ruleText={getRuleText(stat.key, multipliers[stat.key] ?? 0)}
            value={inputs[stat.key]}
            onChange={(value) => onChange(stat.key, value)}
            icon={stat.icon}
            disabled={disabled}
          />
        ))}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  sectionCard: {
    backgroundColor: theme.colors.surfaceAlt,
    borderRadius: 22,
    borderWidth: 1,
    padding: 10,
    marginBottom: 12,
    ...theme.shadow.card,
    shadowOpacity: 0.2,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
    elevation: 5,
  },

  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },

  sectionTitle: {
    color: theme.colors.text,
    fontSize: 17,
    fontWeight: '900',
  },

  sectionBadge: {
    minWidth: 28,
    height: 28,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },

  sectionBadgeText: {
    color: '#FFF',
    fontSize: 12,
    fontWeight: '800',
  },

  sectionRows: {
    gap: 8,
  },
})

import { StyleSheet, Text, View } from 'react-native'

import { theme } from '../constants/theme'
import DukePicker from './DukePicker'

type DukeOption = {
  slug: string
  name: string
}

type ScoreChooseDukeCardProps = {
  dukes: DukeOption[]
  selectedSlug: string | null
  onSelect: (slug: string) => void
}

export function ScoreChooseDukeCard({
  dukes,
  selectedSlug,
  onSelect,
}: ScoreChooseDukeCardProps) {
  return (
    <View style={styles.chooseDukeCard}>
      <Text style={styles.chooseDukeTitle}>Choose Duke</Text>

      <DukePicker
        dukes={dukes}
        selectedSlug={selectedSlug}
        onSelect={onSelect}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  chooseDukeCard: {
    backgroundColor: theme.colors.surfaceAlt,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 10,
    marginBottom: 12,
    ...theme.shadow.card,
  },

  chooseDukeTitle: {
    color: theme.colors.text,
    fontSize: 17,
    fontWeight: '900',
    marginBottom: 8,
  },
})

import { useState } from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { theme } from '../../constants/theme'
import { statMetaByKey } from '../../data/statMeta'
import type { LoadedPhoto } from '../../lib/scan/queue'
import type { Check, CheckAnswer } from '../../lib/scan/types'
import { scoreSheetStyles as sheet } from '../score-sheet-styles'
import NumberPad from './NumberPad'
import PhotoCrop from './PhotoCrop'
import ScanButton from './ScanButton'

type Props = {
  check: Check
  /** All open questions, this one first. */
  checks: Check[]
  photos: LoadedPhoto[]
  canAcceptAll: boolean
  onAnswer: (answer: CheckAnswer) => void
  onAcceptAll: () => void
  onRetake: (photoIndex: number) => void
  onAddPhoto: () => void
}

function suggestedLabel(check: Check) {
  return check.options.find((option) => option.id === check.suggestedOptionId)?.label
}

/** One question about the photo, answered with one tap. */
export default function CheckCard({
  check,
  checks,
  photos,
  canAcceptAll,
  onAnswer,
  onAcceptAll,
  onRetake,
  onAddPhoto,
}: Props) {
  const [isTyping, setIsTyping] = useState(false)
  const [isListing, setIsListing] = useState(false)
  const photo = check.photoIndex === null ? null : photos[check.photoIndex]

  if (isTyping) {
    const stat = statMetaByKey[check.affects[0]]
    return (
      <NumberPad
        note={check.title}
        items={[
          {
            key: 'answer',
            label: check.kind === 'count' ? 'Cards' : stat.label,
            icon: stat.icon,
            value: check.currentNumber,
            needsCheck: true,
          },
        ]}
        activeKey="answer"
        onSelectItem={() => {}}
        onValue={(_, value) => onAnswer({ value })}
        onClose={() => setIsTyping(false)}
      />
    )
  }

  if (isListing) {
    return (
      <View style={styles.wrap}>
        <Text style={sheet.sectionTitle} accessibilityRole="header">
          Are all of these right?
        </Text>
        <ScrollView style={styles.list}>
          {checks.map((item) => (
            <Text key={item.id} style={styles.listItem}>
              {item.title} <Text style={styles.listValue}>{suggestedLabel(item)}</Text>
            </Text>
          ))}
        </ScrollView>
        <View style={styles.options}>
          <ScanButton grow label="One by one" onPress={() => setIsListing(false)} />
          <ScanButton grow highlighted label="All right" onPress={onAcceptAll} />
        </View>
      </View>
    )
  }

  return (
    <View style={styles.wrap} testID="check-card">
      {photo ? <PhotoCrop photo={photo} box={check.box} /> : null}
      <View>
        <Text style={sheet.sectionTitle} accessibilityRole="header">
          {check.title}
        </Text>
        <Text style={styles.reason}>{check.reason}</Text>
      </View>
      <View style={styles.options}>
        {check.options.map((option) => (
          <ScanButton
            key={option.id}
            grow
            label={option.label}
            icon={option.action ? 'camera' : undefined}
            highlighted={option.id === check.suggestedOptionId}
            onPress={() => {
              if (option.action === 'retake') onRetake(check.photoIndex ?? 0)
              else if (option.action === 'addPhoto') onAddPhoto()
              else onAnswer({ optionId: option.id })
            }}
          />
        ))}
        {check.allowNumber ? (
          <ScanButton grow label="Other" onPress={() => setIsTyping(true)} />
        ) : null}
      </View>
      {canAcceptAll ? (
        <ScanButton
          kind="link"
          label={`See all ${checks.length} questions at once`}
          onPress={() => setIsListing(true)}
        />
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  reason: { ...sheet.statusText, color: theme.colors.textSecondary, marginTop: 2 },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  list: { maxHeight: 220 },
  listItem: { color: theme.colors.textSecondary, fontSize: 14, lineHeight: 24 },
  listValue: { color: theme.colors.gold, fontWeight: '900' },
})

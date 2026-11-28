import { Image, Pressable, StyleSheet, Text, View } from 'react-native'

import { theme } from '../constants/theme'
import type { DukeCard } from '../data/cards'
import { cardImages } from '../data/cardImages'

type SelectedDukeCardProps = {
  selectedDuke: DukeCard
  showChangeDukeButton: boolean
  onChangeDuke: () => void
}

export function SelectedDukeCard({
  selectedDuke,
  showChangeDukeButton,
  onChangeDuke,
}: SelectedDukeCardProps) {
  return (
    <View style={styles.selectedDukeCard}>
      <View style={styles.selectedDukeTop}>
        <View style={styles.dukeThumbWrap}>
          {cardImages[selectedDuke.slug] ? (
            <Image
              source={cardImages[selectedDuke.slug]}
              style={styles.dukeThumb}
              resizeMode="cover"
            />
          ) : (
            <View style={styles.noImageState}>
              <Text style={styles.noImageText}>No image</Text>
            </View>
          )}
        </View>

        <View style={styles.selectedDukeMeta}>
          <Text style={styles.selectedLabel}>Selected duke</Text>
          <Text style={styles.selectedName}>{selectedDuke.name}</Text>
          <Text style={styles.selectedRuleHint}>
            Only relevant scoring rows are shown for this duke.
          </Text>

          {showChangeDukeButton ? (
            <Pressable
              style={({ pressed }) => [
                styles.changeDukeButton,
                pressed && styles.buttonPressed,
              ]}
              onPress={onChangeDuke}
            >
              <Text style={styles.changeDukeButtonText}>Change Duke</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  selectedDukeCard: {
    backgroundColor: theme.colors.surfaceAlt,
    borderRadius: 22,
    padding: 12,
    borderWidth: 1,
    borderColor: theme.colors.borderAccent ?? theme.colors.accent,
    marginBottom: 12,
    ...theme.shadow.card,
  },

  selectedDukeTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },

  dukeThumbWrap: {
    width: 108,
    height: 108,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: theme.colors.backgroundAlt,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    shadowColor: '#A78BFA',
    shadowOpacity: 0.14,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 0 },
    elevation: 3,
  },

  dukeThumb: {
    width: '100%',
    height: '100%',
  },

  selectedDukeMeta: {
    flex: 1,
    minWidth: 0,
  },

  noImageState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.backgroundAlt,
  },

  noImageText: {
    color: theme.colors.textMuted ?? '#B8A8D4',
    fontSize: 12,
    fontWeight: '700',
  },

  selectedLabel: {
    color: theme.colors.textMuted ?? '#A99BC8',
    fontSize: 10,
    fontWeight: '700',
    marginBottom: 3,
  },

  selectedName: {
    color: theme.colors.text,
    fontSize: 20,
    fontWeight: '900',
    marginBottom: 6,
  },

  selectedRuleHint: {
    color: theme.colors.textSecondary ?? theme.colors.textMuted,
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 17,
    marginBottom: 10,
  },

  changeDukeButton: {
    backgroundColor: theme.colors.surfaceRaised,
    borderRadius: 16,
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignSelf: 'stretch',
  },

  changeDukeButtonText: {
    color: theme.colors.text,
    fontSize: 13,
    fontWeight: '900',
    textAlign: 'center',
  },

  buttonPressed: {
    transform: [{ scale: 0.98 }],
    opacity: 0.92,
  },
})

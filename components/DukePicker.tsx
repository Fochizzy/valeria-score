import React from 'react'
import {
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { cardImages } from '../data/cardImages'
import { theme } from '../constants/theme'
import { cards } from '../data/cards'
import { describeDukeScoring } from '../lib/duke-rule-text'

type DukeOption = {
  slug: string
  name: string
}

type DukePickerProps = {
  dukes: DukeOption[]
  selectedSlug: string | null
  onSelect: (slug: string) => void
}

// Some pictures print a wrong rule (docs/duke-scoring-check.md), so a screen
// reader gets the real one.
function describe(duke: DukeOption) {
  const card = cards.find((item) => item.slug === duke.slug)
  return card ? `${duke.name}. ${describeDukeScoring(card)}` : duke.name
}

// Duke art is square and already carries the duke's name and scoring text,
// so each tile shows the full card in a silver frame with no extra caption.
export default function DukePicker({
  dukes,
  selectedSlug,
  onSelect,
}: DukePickerProps) {
  return (
    <View style={styles.grid}>
      {dukes.map((duke) => {
        const isSelected = selectedSlug === duke.slug
        const imageSource = cardImages[duke.slug]

        return (
          <Pressable
            key={duke.slug}
            onPress={() => onSelect(duke.slug)}
            accessibilityRole="button"
            accessibilityLabel={describe(duke)}
            accessibilityState={{ selected: isSelected }}
            style={({ pressed }) => [
              styles.card,
              isSelected && styles.cardSelected,
              selectedSlug && !isSelected && styles.cardMuted,
              pressed && styles.cardPressed,
            ]}
          >
            {imageSource ? (
              <Image source={imageSource} style={styles.image} resizeMode="cover" />
            ) : (
              <View style={styles.imageFallback}>
                <Text style={styles.imageFallbackTitle}>{duke.name}</Text>
              </View>
            )}
          </Pressable>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 12,
  },

  card: {
    width: '48.5%',
    aspectRatio: 1,
    borderRadius: theme.radius.md,
    borderWidth: 1.5,
    borderColor: theme.colors.silverSoft,
    backgroundColor: theme.colors.backgroundAlt,
    overflow: 'hidden',
    ...theme.shadow.card,
  },

  cardSelected: {
    borderWidth: 2,
    borderColor: theme.colors.silverBright,
    ...theme.shadow.glow,
    shadowOpacity: 0.6,
    shadowRadius: 14,
  },

  cardMuted: {
    opacity: 0.4,
  },

  cardPressed: {
    opacity: 0.9,
    transform: [{ scale: 0.97 }],
  },

  image: {
    width: '100%',
    height: '100%',
  },

  imageFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 10,
  },

  imageFallbackTitle: {
    ...theme.typography.headline,
    fontSize: 16,
    textAlign: 'center',
  },
})

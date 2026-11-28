import { Image, StyleSheet, Text, View } from 'react-native'

import { theme } from '../constants/theme'
import type { DukeCard } from '../data/cards'
import { cardImages } from '../data/cardImages'

type ScoreHeroProps = {
  selectedDuke: DukeCard | null
  isGuestMode: boolean
  totalScore: number
  heroStateLabel: string
  lastSavedAt: string
}

export function ScoreHero({
  selectedDuke,
  isGuestMode,
  totalScore,
  heroStateLabel,
  lastSavedAt,
}: ScoreHeroProps) {
  if (!selectedDuke) {
    return (
      <View style={styles.emptyHero}>
        <Text style={styles.emptyHeroKicker}>Valeria score</Text>
        <Text style={styles.emptyHeroTitle}>Choose a Duke to Start</Text>
        <Text style={styles.emptyHeroText}>
          Pick your duke first, then the scoring rows will appear automatically.
        </Text>
      </View>
    )
  }

  return (
    <View style={styles.heroCard}>
      {cardImages[selectedDuke.slug] ? (
        <Image
          source={cardImages[selectedDuke.slug]}
          style={styles.heroImage}
          resizeMode="cover"
        />
      ) : null}

      <View style={styles.heroOverlay}>
        <View style={styles.heroTopRow}>
          <View style={styles.heroTitleWrap}>
            <Text style={styles.heroKicker}>{isGuestMode ? 'Guest entry' : 'Score entry'}</Text>
            <Text style={styles.heroTitle}>{selectedDuke.name}</Text>
          </View>

          <View style={styles.heroMiniTotal}>
            <Text style={styles.heroMiniTotalLabel}>Live total</Text>
            <Text style={styles.heroMiniTotalValue}>{totalScore}</Text>
          </View>
        </View>

        <View style={styles.heroMetaRow}>
          <View style={styles.heroMetaChip}>
            <Text style={styles.heroMetaText}>{heroStateLabel}</Text>
          </View>

          {lastSavedAt ? (
            <View style={styles.heroMetaChip}>
              <Text style={styles.heroMetaText}>
                Saved {new Date(lastSavedAt).toLocaleDateString()}
              </Text>
            </View>
          ) : null}
        </View>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  heroCard: {
    height: 220,
    borderRadius: 22,
    overflow: 'hidden',
    marginBottom: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    backgroundColor: theme.colors.surfaceAlt,
    shadowColor: '#A78BFA',
    shadowOpacity: 0.16,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 0 },
    elevation: 4,
  },

  heroImage: {
    width: '100%',
    height: '100%',
    position: 'absolute',
  },

  heroOverlay: {
    flex: 1,
    justifyContent: 'space-between',
    padding: 16,
    backgroundColor: 'rgba(8, 5, 18, 0.52)',
  },

  heroTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
  },

  heroTitleWrap: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'flex-end',
  },

  heroKicker: {
    color: '#E9DEFF',
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 6,
  },

  heroTitle: {
    color: '#FFF',
    fontSize: 24,
    lineHeight: 28,
    fontWeight: '900',
  },

  heroMiniTotal: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(20, 15, 31, 0.86)',
    borderWidth: 1,
    borderColor: '#C4B5FD',
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minWidth: 92,
  },

  heroMiniTotalLabel: {
    color: '#D8CDED',
    fontSize: 10,
    fontWeight: '700',
    marginBottom: 2,
  },

  heroMiniTotalValue: {
    color: '#FFF',
    fontSize: 24,
    fontWeight: '900',
    textAlign: 'right',
  },

  heroMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },

  heroMetaChip: {
    backgroundColor: 'rgba(20, 15, 31, 0.82)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },

  heroMetaText: {
    color: '#F3EEFF',
    fontSize: 11,
    fontWeight: '700',
  },

  emptyHero: {
    backgroundColor: theme.colors.surfaceAlt,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 18,
    marginBottom: 12,
    ...theme.shadow.card,
  },

  emptyHeroKicker: {
    color: theme.colors.textMuted ?? '#B8A8D4',
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 8,
  },

  emptyHeroTitle: {
    color: theme.colors.text,
    fontSize: 24,
    fontWeight: '900',
    marginBottom: 6,
  },

  emptyHeroText: {
    color: theme.colors.textSecondary ?? theme.colors.textMuted,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '700',
  },
})

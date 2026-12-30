import { useMemo, useState } from 'react'
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { router, Stack, useLocalSearchParams } from 'expo-router'
import DukePicker from '../components/DukePicker'
import { cards } from '../data/cards'
import { cardImages } from '../data/cardImages'
import { theme } from '../constants/theme'

const logo = require('../assets/valeria_logo.jpeg')

export default function DukeSelectScreen() {
  const params = useLocalSearchParams<{
    sessionId?: string
    joinCode?: string
  }>()

  const [query, setQuery] = useState('')
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null)

  const dukeCards = useMemo(() => {
    return cards.filter((card) => card.slug !== '00_duke')
  }, [])

  const filteredDukes = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return dukeCards

    return dukeCards.filter((card) => card.name.toLowerCase().includes(q))
  }, [dukeCards, query])

  const selectedCard = useMemo(() => {
    if (!selectedSlug) return null
    return dukeCards.find((card) => card.slug === selectedSlug) ?? null
  }, [dukeCards, selectedSlug])

  const resultLabel = useMemo(() => {
    if (selectedCard) return 'Duke ready'

    const count = filteredDukes.length
    if (query.trim()) {
      return count === 1 ? '1 match' : `${count} matches`
    }

    return count === 1 ? '1 duke' : `${count} dukes`
  }, [filteredDukes.length, query, selectedCard])

  function handleUseDuke() {
    if (!selectedCard) return

    router.replace({
      pathname: '/score',
      params: {
        selectedSlug: selectedCard.slug,
        sessionId: typeof params.sessionId === 'string' ? params.sessionId : '',
        joinCode: typeof params.joinCode === 'string' ? params.joinCode : '',
      },
    })
  }

  function handleSelectDuke(slug: string) {
    setSelectedSlug(slug)
    setQuery('')
  }

  function handleChangeDuke() {
    setSelectedSlug(null)
    setQuery('')
  }

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      <Stack.Screen options={{ headerShown: false }} />

      <View style={styles.heroCard}>
        <View style={styles.logoWrap}>
          <Image source={logo} style={styles.logo} resizeMode="contain" />
        </View>

        <Text style={styles.kicker}>Duke Selection</Text>
        <Text style={styles.heroTitle}>Pick Your Duke</Text>
        <Text style={styles.heroSubtitle}>
          {selectedCard
            ? 'Your choice is locked in below. Review it, then move straight into scoring.'
            : 'Search the duke deck, compare the card art, and tap one to preview your choice.'}
        </Text>

        <View style={styles.heroMetaRow}>
          <View style={styles.countPill}>
            <Text style={styles.countPillText}>{resultLabel}</Text>
          </View>

          {selectedCard ? (
            <View style={styles.statusPill}>
              <Text style={styles.statusPillText}>Selected</Text>
            </View>
          ) : null}
        </View>
      </View>

      {!selectedCard ? (
        <>
          <View style={styles.searchCard}>
            <TextInput
              style={styles.search}
              value={query}
              onChangeText={setQuery}
              placeholder="Search dukes"
              placeholderTextColor={theme.colors.textMuted}
            />
          </View>

          <View style={styles.sectionCard}>
            <DukePicker
              dukes={filteredDukes.map((duke) => ({
                slug: duke.slug,
                name: duke.name,
              }))}
              selectedSlug={selectedSlug}
              onSelect={handleSelectDuke}
            />
          </View>
        </>
      ) : (
        <View style={styles.selectedCard}>
          <View style={styles.selectedImageWrap}>
            {cardImages[selectedCard.slug] ? (
              <Image
                source={cardImages[selectedCard.slug]}
                style={styles.selectedImage}
                resizeMode="cover"
              />
            ) : (
              <View style={styles.noImageState}>
                <Text style={styles.noImageTitle}>Image Not Found</Text>
                <Text style={styles.noImageText}>{selectedCard.name}</Text>
              </View>
            )}
          </View>

          <Text style={styles.selectedLabel}>Selected Duke</Text>
          <Text style={styles.selectedName}>{selectedCard.name}</Text>

          <View style={styles.actionStack}>
            <Pressable
              style={({ pressed }) => [
                styles.primaryButton,
                pressed && styles.buttonPressed,
              ]}
              onPress={handleUseDuke}
            >
              <Text style={styles.primaryButtonText}>Use this Duke</Text>
            </Pressable>

            <Pressable
              style={({ pressed }) => [
                styles.secondaryButton,
                pressed && styles.buttonPressed,
              ]}
              onPress={handleChangeDuke}
            >
              <Text style={styles.secondaryButtonText}>Change</Text>
            </Pressable>
          </View>
        </View>
      )}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },

  content: {
    padding: 16,
    paddingBottom: 28,
  },

  heroCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.xxl,
    borderWidth: 1,
    borderColor: theme.colors.borderSoft,
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 22,
    marginBottom: 14,
    ...theme.shadow.glow,
  },

  logoWrap: {
    width: 164,
    height: 88,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },

  logo: {
    width: 156,
    height: 82,
  },

  kicker: {
    color: theme.colors.primaryLight,
    fontSize: 11,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 1.1,
    marginBottom: 6,
  },

  heroTitle: {
    color: theme.colors.text,
    fontSize: 28,
    lineHeight: 32,
    fontWeight: '900',
    textAlign: 'center',
    marginBottom: 8,
  },

  heroSubtitle: {
    color: theme.colors.textSecondary,
    fontSize: 14,
    lineHeight: 21,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 14,
  },

  heroMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },

  countPill: {
    minHeight: 34,
    borderRadius: theme.radius.pill,
    backgroundColor: 'rgba(220, 203, 255, 0.12)',
    borderWidth: 1,
    borderColor: theme.colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    paddingVertical: 7,
  },

  countPillText: {
    color: theme.colors.accent,
    fontSize: 12,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },

  statusPill: {
    minHeight: 34,
    borderRadius: theme.radius.pill,
    backgroundColor: 'rgba(112, 215, 165, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(112, 215, 165, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    paddingVertical: 7,
  },

  statusPillText: {
    color: theme.colors.success,
    fontSize: 12,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },

  searchCard: {
    backgroundColor: theme.colors.surfaceAlt,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 10,
    marginBottom: 10,
    ...theme.shadow.card,
  },

  search: {
    backgroundColor: theme.colors.backgroundAlt,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: theme.colors.border,
    color: theme.colors.text,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 15,
    fontWeight: '700',
  },

  sectionCard: {
    backgroundColor: theme.colors.surfaceAlt,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 10,
    ...theme.shadow.card,
  },

  selectedCard: {
    backgroundColor: theme.colors.surfaceAlt,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: theme.colors.borderAccent ?? theme.colors.accent,
    padding: 14,
    alignItems: 'center',
    ...theme.shadow.glowStrong,
  },

  selectedImageWrap: {
    width: '100%',
    maxWidth: 640,
    aspectRatio: 0.92,
    borderRadius: 22,
    overflow: 'hidden',
    backgroundColor: theme.colors.backgroundAlt,
    marginBottom: 14,
  },

  selectedImage: {
    width: '100%',
    height: '100%',
  },

  noImageState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },

  noImageTitle: {
    color: theme.colors.text,
    fontSize: 16,
    fontWeight: '900',
    marginBottom: 6,
  },

  noImageText: {
    color: theme.colors.textMuted,
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
  },

  selectedLabel: {
    color: theme.colors.textMuted,
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: 6,
    textAlign: 'center',
  },

  selectedName: {
    color: theme.colors.text,
    fontSize: 24,
    fontWeight: '900',
    textAlign: 'center',
    marginBottom: 14,
  },

  actionStack: {
    width: '100%',
    gap: 10,
  },

  secondaryButton: {
    width: '100%',
    backgroundColor: 'transparent',
    paddingVertical: 8,
  },

  secondaryButtonText: {
    color: theme.colors.textMuted,
    fontSize: 14,
    fontWeight: '900',
    textAlign: 'center',
  },

  primaryButton: {
    width: '100%',
    backgroundColor: theme.colors.accent,
    borderRadius: 18,
    paddingVertical: 16,
    ...theme.shadow.glow,
  },

  primaryButtonText: {
    color: theme.colors.background,
    fontSize: 14,
    fontWeight: '900',
    textAlign: 'center',
  },

  buttonPressed: {
    transform: [{ scale: 0.98 }],
    opacity: 0.92,
  },
})

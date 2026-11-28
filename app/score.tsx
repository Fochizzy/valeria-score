import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Alert,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import * as Haptics from 'expo-haptics'
import { ScoreChooseDukeCard } from '../components/ScoreChooseDukeCard'
import { ScoreFooterActions } from '../components/ScoreFooterActions'
import { ScoreHeaderBar } from '../components/ScoreHeaderBar'
import { ScoreHero } from '../components/ScoreHero'
import { ScoreSavePanel } from '../components/ScoreSavePanel'
import { ScoreStatSection } from '../components/ScoreStatSection'
import { ScoreStateBanner } from '../components/ScoreStateBanner'
import { SelectedDukeCard } from '../components/SelectedDukeCard'
import { theme } from '../constants/theme'
import { cards, type DukeCard, type StatKey } from '../data/cards'
import { getStatsForCard } from '../data/statMeta'
import {
  calculateTotalScore,
  createEmptyInputs,
  hasAnyInput,
  type ScoreInputs,
} from '../lib/scoring'
import {
  loadScoreScreenExistingState,
  saveScoreScreen,
} from '../lib/score-screen-controller'
import {
  loadMyExistingScore,
  saveMyScore,
} from '../lib/scores'
import {
  buildScoreCompareRoute,
  buildScoreLoadOptions,
  normalizeScoreInputValue,
  normalizeScoreRouteParams,
  resolveScoreResetAction,
  resolveScoreSaveButtonState,
  resolveScoreScreenState,
} from '../lib/score-screen-state'
import { groupVisibleScoreStats, type ScoreSectionTitle } from '../lib/score-section-state'
import { getActiveSessionId } from '../lib/sessions'
import { supabase } from '../lib/supabase'

export default function ScoreScreen() {
  const params = useLocalSearchParams<{
    selectedSlug?: string
    sessionId?: string
    joinCode?: string
    guestMode?: string
    guestName?: string
    guestEntryId?: string
    guestProfileId?: string
  }>()

  const routeParams = useMemo(
    () =>
      normalizeScoreRouteParams({
        selectedSlug: typeof params.selectedSlug === 'string' ? params.selectedSlug : '',
        sessionId: typeof params.sessionId === 'string' ? params.sessionId : '',
        joinCode: typeof params.joinCode === 'string' ? params.joinCode : '',
        guestMode: typeof params.guestMode === 'string' ? params.guestMode : '',
        guestName: typeof params.guestName === 'string' ? params.guestName : '',
        guestEntryId: typeof params.guestEntryId === 'string' ? params.guestEntryId : '',
        guestProfileId:
          typeof params.guestProfileId === 'string' ? params.guestProfileId : '',
      }),
    [
      params.guestEntryId,
      params.guestMode,
      params.guestName,
      params.guestProfileId,
      params.joinCode,
      params.selectedSlug,
      params.sessionId,
    ]
  )

  const {
    guestEntryId,
    guestName,
    guestProfileId,
    isGuestMode,
    joinCode,
  } = routeParams

  const dukeCards = useMemo(
    () => (cards as DukeCard[]).filter((card) => card.slug !== '00_duke'),
    []
  )

  const initialSlug = routeParams.selectedSlug

  const [selectedSlug, setSelectedSlug] = useState<string | null>(initialSlug)
  const [inputs, setInputs] = useState<ScoreInputs>(createEmptyInputs())
  const [saving, setSaving] = useState(false)
  const [loadingExisting, setLoadingExisting] = useState(true)
  const [isLocked, setIsLocked] = useState(false)
  const [lastSavedAt, setLastSavedAt] = useState<string>('')

  const selectedDuke = useMemo(() => {
    if (!selectedSlug) return null
    return dukeCards.find((card) => card.slug === selectedSlug) ?? null
  }, [dukeCards, selectedSlug])

  const visibleStats = useMemo(() => {
    if (!selectedDuke) return []
    return getStatsForCard(selectedDuke.multipliers)
  }, [selectedDuke])

  const groupedStats = useMemo(() => {
    return groupVisibleScoreStats(visibleStats)
  }, [visibleStats])

  const totalScore = useMemo(() => {
    if (!selectedDuke) return 0
    return calculateTotalScore(selectedDuke, inputs)
  }, [inputs, selectedDuke])

  const statSections = useMemo<{ title: ScoreSectionTitle; items: typeof groupedStats.resources }[]>(
    () => [
      { title: 'Resources', items: groupedStats.resources },
      { title: 'Equipment', items: groupedStats.equipment },
      { title: 'Counts', items: groupedStats.counts },
      { title: 'Points', items: groupedStats.points },
    ],
    [groupedStats]
  )

  const scoreLoadOptions = useMemo(
    () =>
      buildScoreLoadOptions({
        isGuestMode,
        guestProfileId,
        guestEntryId,
      }),
    [guestEntryId, guestProfileId, isGuestMode]
  )

  const saveButtonState = useMemo(
    () =>
      resolveScoreSaveButtonState({
        selectedDukeSlug: selectedDuke?.slug ?? '',
        saving,
        loadingExisting,
        isGuestMode,
      }),
    [isGuestMode, loadingExisting, saving, selectedDuke?.slug]
  )

  const scoreScreenState = useMemo(
    () =>
      resolveScoreScreenState({
        loadingExisting,
        isLocked,
      }),
    [isLocked, loadingExisting]
  )

  const loadExistingScore = useCallback(async () => {
    try {
      const loadedState = await loadScoreScreenExistingState(
        {
          routeSessionId: routeParams.sessionId,
          initialSlug,
          dukeCards,
          scoreLoadOptions,
        },
        {
          getActiveSessionId,
          loadMyExistingScore,
        }
      )

      if (loadedState) {
        setSelectedSlug(loadedState.selectedSlug)
        setInputs(loadedState.inputs)
        setLastSavedAt(loadedState.lastSavedAt)
        setIsLocked(loadedState.isLocked)
      }
    } catch (err) {
      console.error(err)
    } finally {
      setLoadingExisting(false)
    }
  }, [
    dukeCards,
    initialSlug,
    routeParams.sessionId,
    scoreLoadOptions,
  ])

  useEffect(() => {
    loadExistingScore()
  }, [loadExistingScore])

  function updateInput(key: StatKey, value: number) {
    if (isLocked) return

    setInputs((current) => ({
      ...current,
      [key]: normalizeScoreInputValue(value),
    }))
  }

  function confirmReset() {
    const resetAction = resolveScoreResetAction({
      isLocked,
      hasAnyInputs: hasAnyInput(inputs),
    })

    if (resetAction.kind === 'blocked') {
      Alert.alert(resetAction.title, resetAction.message)
      return
    }

    if (resetAction.kind === 'clear') {
      setInputs(createEmptyInputs())
      return
    }

    Alert.alert(
      resetAction.title,
      resetAction.message,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear',
          style: 'destructive',
          onPress: () => setInputs(createEmptyInputs()),
        },
      ]
    )
  }

  async function handleSaveScore() {
    try {
      setSaving(true)

      const result = await saveScoreScreen(
        {
          routeSessionId: routeParams.sessionId,
          selectedDukeSlug: selectedDuke?.slug ?? '',
          isLocked,
          isGuestMode,
          guestName,
          guestProfileId,
          guestEntryId,
          inputs,
          totalScore,
          joinCode,
        },
        {
          getActiveSessionId,
          getCurrentUserId: async () => {
            const {
              data: { user },
              error: userError,
            } = await supabase.auth.getUser()

            if (userError || !user) {
              throw new Error('User not authenticated')
            }

            return user.id
          },
          saveMyScore,
          triggerSaveImpact: () =>
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium),
          getNowIso: () => new Date().toISOString(),
        }
      )

      if (result.kind !== 'saved') {
        Alert.alert(result.title, result.message)

        if (result.redirectToHome) {
          router.replace('/')
        }

        return
      }

      setIsLocked(false)
      setLastSavedAt(result.lastSavedAt)

      router.replace(result.compareRoute)
    } catch (err: any) {
      Alert.alert('Save failed', err?.message ?? 'Unknown error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <ScoreHeaderBar
        isGuestMode={isGuestMode}
        guestName={guestName}
        joinCode={joinCode}
      />

      <ScoreHero
        selectedDuke={selectedDuke}
        isGuestMode={isGuestMode}
        totalScore={totalScore}
        heroStateLabel={scoreScreenState.heroStateLabel}
        lastSavedAt={lastSavedAt}
      />

      <ScoreStateBanner
        showLoadingCard={scoreScreenState.showLoadingCard}
        showLockedCard={scoreScreenState.showLockedCard}
        lastSavedAt={lastSavedAt}
        onViewResults={() => router.replace(buildScoreCompareRoute(routeParams.sessionId, joinCode))}
      />

      <View
        pointerEvents={scoreScreenState.contentPointerEvents}
        style={scoreScreenState.shouldDimContent ? styles.lockedBlock : undefined}
      >
        {!selectedDuke ? (
          <ScoreChooseDukeCard
            dukes={dukeCards.map((duke) => ({
              slug: duke.slug,
              name: duke.name,
            }))}
            selectedSlug={selectedSlug}
            onSelect={setSelectedSlug}
          />
        ) : (
          <SelectedDukeCard
            selectedDuke={selectedDuke}
            showChangeDukeButton={scoreScreenState.showChangeDukeButton}
            onChangeDuke={() => setSelectedSlug(null)}
          />
        )}

        {selectedDuke ? (
          statSections.map((section) => (
            <ScoreStatSection
              key={section.title}
              title={section.title}
              items={section.items}
              multipliers={selectedDuke.multipliers}
              inputs={inputs}
              onChange={updateInput}
              disabled={isLocked}
            />
          ))
        ) : null}
      </View>

      <ScoreSavePanel
        total={totalScore}
        subtitle={selectedDuke ? selectedDuke.name : 'No duke selected'}
        showSaveButton={scoreScreenState.showSaveButton}
        showLockedSummary={scoreScreenState.showLockedSummary}
        saveButtonLabel={saveButtonState.label}
        saveButtonDisabled={saveButtonState.disabled}
        onSave={handleSaveScore}
      />

      <ScoreFooterActions
        onClear={confirmReset}
        onBack={() => router.back()}
      />
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },

  content: {
    padding: 12,
    paddingBottom: 28,
  },

  lockedBlock: {
    opacity: 0.55,
  },
})

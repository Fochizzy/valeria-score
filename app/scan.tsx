import { useCallback, useEffect, useMemo, useState } from 'react'
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, View } from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import * as Haptics from 'expo-haptics'
import { Redirect, router, useLocalSearchParams } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import CountBadge from '../components/CountBadge'
import DukePicker from '../components/DukePicker'
import CheckCard from '../components/scan/CheckCard'
import NumberPad from '../components/scan/NumberPad'
import ScanButton from '../components/scan/ScanButton'
import { useScanSession } from '../components/scan/useScanSession'
import { getSectionAccent, scoreSheetStyles as sheet } from '../components/score-sheet-styles'
import { ResourceFormulaChip, ScoreRow } from '../components/ScoreRow'
import { ScoreTotal } from '../components/ScoreTotal'
import ScreenBackLink from '../components/ScreenBackLink'
import { theme } from '../constants/theme'
import { cardImages } from '../data/cardImages'
import { cards, type StatKey } from '../data/cards'
import { getStatsForCard, statMetaByKey, type StatMetaItem } from '../data/statMeta'
import { performSafeBackNavigation } from '../lib/back-navigation'
import { loadCompareDashboardData } from '../lib/compare-dashboard-data'
import type { CompareEntry } from '../lib/compare-entries'
import { buildCompareEntryScoreRoute } from '../lib/compare-score-route'
import { sessionUiCopy } from '../lib/p3-feedback'
import { getTrackedPreviousRoute, markTrackedBackNavigation } from '../lib/route-history'
import { isPhotoScoringOn } from '../lib/features'
import { handOverPhotos, pickPhotos } from '../lib/scan/camera'
import { PHOTO_PERMISSION_TEXT } from '../lib/scan/photo-permission'
import { ALWAYS_SCORED_TOKENS } from '../lib/scan/review'
import { submitScore, useKeptScores } from '../lib/score-outbox-client'
import { getScoreRowLayout } from '../lib/score-row-layout'
import { buildScoreDraftStorageKey } from '../lib/score-screen-state'
import { groupScoreScreenStats } from '../lib/score-stat-layout'
import { loadMyExistingScore } from '../lib/scores'
import { getResourceGroups, getRuleText } from '../lib/scoring'
import { Alert } from '../lib/themed-alert'

type SeatParams = {
  sessionId?: string
  joinCode?: string
  selectedSlug?: string
  guestMode?: string
  guestName?: string
  guestEntryId?: string
  guestProfileId?: string
  addedUserId?: string
  addedPlayerName?: string
}

type NextSeat = { label: string; seatKey: string; params: SeatParams }

const SECTIONS = [
  ['Resources', 'resources'],
  ['Symbols', 'equipment'],
  ['Monster Symbols', 'monsterSymbols'],
  ['Counts', 'counts'],
  ['Points on Cards', 'points'],
] as const

function seatKeyOf(params: SeatParams) {
  return buildScoreDraftStorageKey({
    sessionId: params.sessionId,
    guestMode: params.guestMode === '1',
    guestProfileId: params.guestProfileId || null,
    guestEntryId: params.guestEntryId || null,
    addedUserId: params.addedUserId || null,
  })
}

export default function ScanScreen() {
  const params = useLocalSearchParams<SeatParams>()
  const seatKey = seatKeyOf(params)

  if (!isPhotoScoringOn()) return <Redirect href="/" />

  if (!params.sessionId) {
    return (
      <View style={sheet.screen}>
        <View style={[sheet.content, styles.fill]}>
          <View style={sheet.errorCard}>
            <Text style={sheet.errorTitle}>Missing session</Text>
            <Text style={sheet.errorText}>Start or join a session before entering scores.</Text>
            <View style={sheet.inlineButtons}>
              <ScanButton grow kind="primary" label="Go Home" onPress={() => router.replace('/')} />
            </View>
          </View>
        </View>
      </View>
    )
  }

  // A new player starts from a clean screen.
  return <ScanFlow key={seatKey} seatKey={seatKey} params={params} />
}

function ScanFlow({ seatKey, params }: { seatKey: string; params: SeatParams }) {
  const insets = useSafeAreaInsets()
  const sessionId = params.sessionId ?? ''
  const joinCode = params.joinCode ?? ''
  const isGuest = params.guestMode === '1'
  const name = (isGuest ? params.guestName : params.addedPlayerName) || ''

  const scan = useScanSession({
    seatKey,
    sessionId,
    initialDuke: params.selectedSlug || null,
  })
  const { duke, review, progress, problem, session } = scan

  const [padKey, setPadKey] = useState<StatKey | null>(null)
  const [isPickingDuke, setIsPickingDuke] = useState(false)
  const [baseUpdatedAt, setBaseUpdatedAt] = useState<string | null>(null)
  const [isFinished, setIsFinished] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [savedTotal, setSavedTotal] = useState<number | null>(null)
  const [entries, setEntries] = useState<{ list: CompareEntry[]; userId: string } | null>(null)
  const keptScores = useKeptScores()
  const isKept = (key: string) => keptScores.some((kept) => kept.seatKey.startsWith(`${key}@`))

  // In a browser the next screen is a separate download: get it while there
  // is a signal.
  useEffect(() => {
    void import('./compare').catch(() => {})
  }, [])

  useEffect(() => {
    let cancelled = false
    loadMyExistingScore(sessionId, {
      guestMode: isGuest,
      guestProfileId: params.guestProfileId || null,
      guestEntryId: params.guestEntryId || null,
      addedUserId: params.addedUserId || null,
    })
      .then((row) => {
        if (cancelled || !row) return
        setBaseUpdatedAt(row.updated_at)
        setIsFinished(row.game_locked)
      })
      // Offline: the outbox sorts it out when the score is sent.
      .catch((error) => console.warn('Could not load the saved score.', error))
    return () => {
      cancelled = true
    }
  }, [isGuest, params.addedUserId, params.guestEntryId, params.guestProfileId, sessionId])

  // Who else this phone still has to score. Loaded early, so that it is there
  // after a Save without a signal.
  const loadEntries = useCallback(async () => {
    try {
      const data = await loadCompareDashboardData(sessionId)
      setEntries({ list: data.scores, userId: data.currentUserId })
    } catch (error) {
      console.warn('Could not load the other players.', error)
    }
  }, [sessionId])
  useEffect(() => {
    void loadEntries()
  }, [loadEntries])

  const nextSeats = useMemo<NextSeat[]>(() => {
    if (!entries) return []
    return entries.list.flatMap((entry) => {
      if (entry.locked || (entry.hasScore && entry.confirmedForCurrentRevision)) return []
      const route = buildCompareEntryScoreRoute(entry, {
        sessionId,
        joinCode,
        currentUserId: entries.userId,
      })
      const key = route ? seatKeyOf(route.params) : seatKey
      return !route || key === seatKey
        ? []
        : [{ label: entry.label, seatKey: key, params: route.params }]
    })
  }, [entries, joinCode, seatKey, sessionId])

  function goBack() {
    performSafeBackNavigation({
      canGoBack: router.canGoBack(),
      previousHref: getTrackedPreviousRoute(),
      back: () => router.back(),
      markBackNavigation: markTrackedBackNavigation,
      replace: (href) => router.replace(href),
    })
  }

  const openCompare = () =>
    router.replace({ pathname: '/compare', params: { sessionId, joinCode } })

  async function openNext(next: NextSeat) {
    const picked = await pickPhotos('camera')
    if (picked.type === 'canceled') return
    if (picked.type === 'picked') handOverPhotos(next.seatKey, picked.uris)
    else Alert.alert('Camera not available', picked.message)
    router.replace({ pathname: '/scan', params: next.params } as never)
  }

  async function save() {
    if (!duke || isSaving || review.step.type !== 'save') return
    setIsSaving(true)
    try {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {})
      const outcome = await submitScore({
        draftStorageKey: seatKey,
        sessionId,
        joinCode,
        dukeSlug: duke.slug,
        dukeName: duke.name,
        inputs: review.inputs,
        totalScore: review.total,
        baseUpdatedAt,
        seat: {
          guestMode: isGuest,
          guestName: params.guestName || null,
          guestProfileId: params.guestProfileId || null,
          guestEntryId: params.guestEntryId || null,
          addedUserId: params.addedUserId || null,
          addedPlayerName: params.addedPlayerName || null,
        },
      })

      // The banner at the top says why, and what can be done.
      if (outcome.type === 'blocked') return
      if (outcome.type === 'queued' && !outcome.stored) {
        Alert.alert(
          'Not saved yet',
          'This phone has no room to keep your score. Leave this screen open until you are back online.'
        )
        return
      }

      await scan.finish()
      // Older numbers typed on the score sheet are done with, too.
      await AsyncStorage.removeItem(seatKey).catch(() => {})
      setSavedTotal(review.total)
      void loadEntries()
    } catch (error) {
      Alert.alert('Save failed', (error as Error)?.message ?? 'Please try again.')
    } finally {
      setIsSaving(false)
    }
  }

  const isDone = savedTotal !== null
  const hasStarted = session.photos.length > 0 || progress !== null || scan.isTyping
  const isDukeStep = isPickingDuke || (hasStarted && !scan.needsPermission && review.step.type === 'duke')
  const openCount = review.checks.length + review.missing.length
  const chip = isDone
    ? isKept(seatKey)
      ? 'On this phone'
      : 'Saved'
    : isFinished
      ? sessionUiCopy.lockedState
      : progress?.step === 'reading'
        ? 'Reading'
        : hasStarted && !isDukeStep && !scan.needsPermission && openCount > 0
          ? `${openCount} to answer`
          : 'Unsaved'
  const isChipGreen = isDone && !isKept(seatKey)
  const dockStyle = [sheet.totalShell, styles.dock, { marginBottom: insets.bottom + 8 }]

  function renderNumberPad(activeKey: StatKey) {
    const lineKeys = review.lines.map((line) => line.key)
    const keys = [
      ...ALWAYS_SCORED_TOKENS,
      ...(scan.isTyping ? lineKeys : review.missing),
    ].filter((key, index, all) => all.indexOf(key) === index)
    const isMissing = (key: StatKey) =>
      session.entered[key] === undefined && review.unsettled.includes(key)
    const missingTokens = review.missing.filter((key) => ALWAYS_SCORED_TOKENS.includes(key))

    return (
      <NumberPad
        note={
          progress
            ? 'Only if it is not in the photo'
            : scan.isTyping
              ? undefined
              : 'Not seen in the photo'
        }
        items={keys.map((key) => ({
          key,
          label: statMetaByKey[key].label,
          icon: statMetaByKey[key].icon,
          value: isMissing(key) ? null : review.inputs[key],
        }))}
        activeKey={activeKey}
        onSelectItem={(key) => setPadKey(key as StatKey)}
        onValue={(key, value) => {
          scan.enter(key as StatKey, value)
          setPadKey(null)
        }}
        shortcut={
          !progress && missingTokens.length > 1
            ? { label: 'None left', onPress: () => scan.enterZero(missingTokens) }
            : null
        }
      />
    )
  }

  function renderProblem() {
    if (!problem) return null
    const isPhotoProblem = problem.code === 'bad_photo' || problem.code === 'camera'

    return (
      <View accessibilityRole="alert">
        <Text style={sheet.errorTitle}>
          {problem.code === 'offline' ? 'No connection' : 'Photo not read'}
        </Text>
        <Text style={styles.text}>
          {problem.code === 'offline'
            ? 'Your photo is kept on this phone and is read when you are back online.'
            : problem.message}
        </Text>
        <View style={styles.buttons}>
          {problem.canRetry && scan.unreadCount > 0 ? (
            <ScanButton grow label="Try again" onPress={scan.retry} />
          ) : null}
          {isPhotoProblem ? (
            <ScanButton
              grow
              icon="camera"
              label="New photo"
              onPress={() =>
                void scan.takePhoto(
                  'camera',
                  scan.unreadCount > 0 ? session.photos.length - 1 : undefined
                )
              }
            />
          ) : null}
          {scan.isTyping ? null : (
            <ScanButton grow highlighted label="Type it in" onPress={scan.startTyping} />
          )}
        </View>
      </View>
    )
  }

  function renderDock() {
    if (!hasStarted) {
      return (
        <>
          <ScanButton
            kind="primary"
            icon="camera"
            label="Take photo"
            onPress={() => void scan.takePhoto('camera')}
          />
          <View style={styles.row}>
            <ScanButton
              grow
              kind="link"
              label="Choose a photo"
              onPress={() => void scan.takePhoto('library')}
            />
            <ScanButton grow kind="link" label="Type it in" onPress={scan.startTyping} />
          </View>
          {renderProblem()}
        </>
      )
    }

    if (scan.needsPermission) {
      return (
        <View testID="photo-permission">
          <Text style={sheet.statusTitle} accessibilityRole="header">
            Send photos to read your cards?
          </Text>
          <Text style={styles.text}>{PHOTO_PERMISSION_TEXT}</Text>
          <View style={styles.buttons}>
            <ScanButton grow label="Type counts instead" onPress={scan.declinePhotos} />
            <ScanButton
              grow
              kind="primary"
              label="Send photos"
              onPress={scan.allowPhotos}
            />
          </View>
        </View>
      )
    }

    const { step } = review
    const status = progress ? (
      <ReadingStatus
        key={progress.startedAt}
        step={progress.step}
        startedAt={progress.startedAt}
        photoUri={session.photos.at(-1)?.uri}
        onType={scan.isTyping ? undefined : scan.startTyping}
      />
    ) : (
      renderProblem()
    )

    if (step.type === 'check') {
      return (
        <>
          {status}
          <CheckCard
            key={step.check.id}
            check={step.check}
            checks={review.checks}
            photos={session.photos}
            canAcceptAll={review.canAcceptAll}
            onAnswer={(answer) => scan.answer(step.check.id, answer)}
            onAcceptAll={scan.acceptAll}
            onRetake={(index) => void scan.takePhoto('camera', index)}
            onAddPhoto={() => void scan.takePhoto('camera')}
          />
        </>
      )
    }
    if (padKey || step.type === 'number') {
      const key = padKey ?? (step.type === 'number' ? step.key : null)
      if (key && (!problem || scan.isTyping)) {
        return (
          <>
            {status}
            {renderNumberPad(key)}
          </>
        )
      }
    }
    if (step.type === 'save') {
      return (
        <>
          <ScoreTotal total={review.total} savedState="unsaved" />
          <ScanButton
            kind="save"
            label={isSaving ? 'Saving...' : 'Save'}
            disabled={isSaving}
            onPress={() => void save()}
          />
        </>
      )
    }
    return status
  }

  function renderSection(title: string, items: StatMetaItem[]) {
    if (!duke || items.length === 0) return null
    const accent = getSectionAccent(title)
    const isResourceSection = items.every((stat) => getScoreRowLayout(stat.label).resourceFormula)

    return (
      <View key={title} style={[sheet.sectionCard, { borderColor: accent.borderColor }]}>
        <View style={sheet.sectionHeader}>
          <Text style={sheet.sectionTitle}>{title}</Text>
          <CountBadge
            value={items.length}
            size="sm"
            backgroundColor={accent.borderColor}
            borderColor={accent.borderColor}
            textColor="#FFFFFF"
          />
        </View>

        {isResourceSection ? (
          <View style={sheet.sectionFormula}>
            <Text style={sheet.sectionFormulaLabel}>Points</Text>
            {getResourceGroups(duke).map((group) => (
              <ResourceFormulaChip key={group.divisor} group={group} />
            ))}
          </View>
        ) : null}

        <View style={sheet.sectionRows}>
          {items.map((stat) => {
            const status = review.lines.find((line) => line.key === stat.key)?.status
            return (
              <ScoreRow
                key={stat.key}
                label={stat.label}
                ruleText={getRuleText(stat.key, duke.multipliers[stat.key] ?? 0)}
                value={review.inputs[stat.key]}
                onChange={(value) => scan.enter(stat.key, value)}
                icon={stat.icon}
                disabled={isSaving}
                hideRule={isResourceSection}
                resourceGroup={getResourceGroups(duke).find((group) =>
                  group.keys.includes(stat.key)
                )}
                isMissing={status === 'missing'}
                openReason={
                  status === 'missing'
                    ? 'Not entered yet'
                    : status === 'check'
                      ? 'Not sure yet'
                      : undefined
                }
              />
            )
          })}
        </View>
      </View>
    )
  }

  function renderDukeStep() {
    const suggested = review.step.type === 'duke' ? review.step.suggested : null
    const dukes = suggested
      ? [...cards].sort(
          (a, b) => Number(b.slug === suggested.slug) - Number(a.slug === suggested.slug)
        )
      : cards

    return (
      <View style={[sheet.sectionCard, { borderColor: theme.colors.border }]}>
        <View style={sheet.sectionHeader}>
          <Text style={sheet.sectionTitle}>Choose Duke</Text>
          <CountBadge value={dukes.length} size="sm" />
        </View>
        {suggested ? (
          <Text style={[styles.text, styles.dukeHint]}>
            The photo seems to show {suggested.name}. Tap your duke.
          </Text>
        ) : null}
        <DukePicker
          dukes={dukes}
          selectedSlug={isPickingDuke ? duke?.slug ?? null : null}
          onSelect={(slug) => {
            scan.pickDuke(slug)
            setIsPickingDuke(false)
          }}
        />
      </View>
    )
  }

  function renderBody() {
    if (isDone) {
      return (
        <View style={sheet.totalShell}>
          <ScoreTotal
            total={savedTotal}
            savedState="saved"
            savedAtLabel={isKept(seatKey) ? 'on this phone' : undefined}
          />
          <Text style={[styles.text, styles.savedText]} accessibilityLiveRegion="polite">
            {isKept(seatKey)
              ? "Saved on this phone, sending when you're back online."
              : 'Everyone at the table can see this score.'}
          </Text>
        </View>
      )
    }
    if (isFinished) {
      return (
        <View style={sheet.statusCard}>
          <Text style={sheet.statusTitle}>Game finished</Text>
          <Text style={styles.text}>
            The scores are locked. Ask the host to reopen the game to change them.
          </Text>
        </View>
      )
    }
    if (isDukeStep) return renderDukeStep()

    const groups = duke ? groupScoreScreenStats(getStatsForCard(duke.multipliers)) : null

    return (
      <>
        {duke ? (
          <View style={sheet.selectedDukeCard}>
            <Text style={sheet.selectedLabel}>{isGuest ? 'Guest entry' : 'Score entry'}</Text>
            <View style={sheet.selectedDukeTop}>
              <View style={[sheet.dukeThumbWrap, styles.dukeThumb]}>
                <Image source={cardImages[duke.slug]} style={sheet.dukeThumb} resizeMode="cover" />
              </View>
              <View style={[sheet.selectedDukeMeta, styles.dukeMeta]}>
                <View style={sheet.selectedNameRow}>
                  <Text style={sheet.selectedName} numberOfLines={2}>
                    {duke.name}
                  </Text>
                  <View style={sheet.selectedLiveTotal}>
                    <Text style={sheet.selectedLiveTotalLabel}>
                      {openCount > 0 ? 'So far' : sessionUiCopy.liveTotalLabel}
                    </Text>
                    <Text style={sheet.selectedLiveTotalValue}>{review.total}</Text>
                  </View>
                </View>
                <ScanButton label="Change Duke" onPress={() => setIsPickingDuke(true)} />
              </View>
            </View>
          </View>
        ) : null}

        {!hasStarted ? (
          <View style={sheet.statusCard}>
            <Text style={sheet.statusTitle}>Lay out the cards, then take one photo</Text>
            <Text style={styles.text}>
              Spread them so every name shows. Put the duke and the gold, mana, fight and point
              tokens in the photo too. For a lot of cards, take two photos.
            </Text>
          </View>
        ) : null}

        {groups && (session.readings.length > 0 || scan.isTyping)
          ? SECTIONS.map(([title, key]) => renderSection(title, groups[key]))
          : null}

        {session.photos.length > 0 ? (
          <View style={sheet.statusCard}>
            <Text style={sheet.statusTitle}>
              {session.photos.length === 1 ? 'Photo' : 'Photos'}
            </Text>
            <View style={styles.row}>
              {session.photos.map((photo, index) => (
                <View key={photo.id} style={styles.photo}>
                  {photo.uri ? (
                    <Image
                      source={{ uri: photo.uri }}
                      style={styles.photoImage}
                      accessibilityLabel={`Photo ${index + 1}`}
                    />
                  ) : null}
                  <ScanButton
                    kind="link"
                    label="Retake"
                    onPress={() => void scan.takePhoto('camera', index)}
                  />
                </View>
              ))}
              {progress ? null : (
                <View style={styles.addPhoto}>
                  <ScanButton
                    icon="camera-plus"
                    label="Add photo"
                    onPress={() => void scan.takePhoto('camera')}
                  />
                </View>
              )}
            </View>
          </View>
        ) : null}
      </>
    )
  }

  const next = isDone ? nextSeats.find((seat) => !isKept(seat.seatKey)) : undefined

  return (
    <View style={sheet.screen}>
      <ScrollView
        style={styles.fill}
        contentContainerStyle={sheet.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.topRow}>
          <ScreenBackLink
            onPress={isPickingDuke ? () => setIsPickingDuke(false) : goBack}
            disabled={isSaving}
          />
          {scan.canUndo && !isDukeStep && !isDone ? (
            <ScanButton kind="link" icon="undo" label="Undo" onPress={scan.undo} />
          ) : null}
        </View>

        <View style={sheet.titleRow}>
          <View style={sheet.titleTextWrap}>
            <Text style={sheet.titleText} accessibilityRole="header">
              Card Photo
            </Text>
            {name ? <Text style={sheet.titleSubtitle}>{name}</Text> : null}
          </View>
          <View
            style={[
              sheet.savedChip,
              isChipGreen ? sheet.savedChipSaved : sheet.savedChipUnsaved,
            ]}
          >
            <Text
              style={[
                sheet.savedChipText,
                isChipGreen ? sheet.savedChipTextSaved : sheet.savedChipTextUnsaved,
              ]}
            >
              {chip}
            </Text>
          </View>
        </View>

        {renderBody()}
      </ScrollView>

      {isDone || isFinished ? (
        <View style={dockStyle}>
          {next ? (
            <ScanButton
              kind="primary"
              icon="camera"
              label={`Photograph ${next.label}'s cards`}
              onPress={() => void openNext(next)}
            />
          ) : null}
          <ScanButton
            kind={next ? 'secondary' : 'primary'}
            label="Compare Scores"
            onPress={openCompare}
          />
        </View>
      ) : isDukeStep || !scan.isLoaded ? null : (
        <View style={dockStyle}>{renderDock()}</View>
      )}
    </View>
  )
}

/** Only says what is known: the step and the time it has taken. */
function ReadingStatus({
  step,
  startedAt,
  photoUri,
  onType,
}: {
  step: 'preparing' | 'reading'
  startedAt: number
  photoUri?: string
  onType?: () => void
}) {
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    const timer = setInterval(
      () => setSeconds(Math.floor((Date.now() - startedAt) / 1000)),
      1000
    )
    return () => clearInterval(timer)
  }, [startedAt])

  return (
    <View style={styles.reading}>
      {photoUri ? <Image source={{ uri: photoUri }} style={styles.readingImage} /> : null}
      <View style={styles.fill}>
        <Text style={sheet.sectionTitle} accessibilityLiveRegion="polite">
          {step === 'preparing' ? 'Getting the photo ready' : 'Reading the cards'}
        </Text>
        <Text style={styles.text}>
          {step === 'reading' && seconds >= 20
            ? `${seconds} s. A full table can take up to a minute.`
            : `${seconds} s`}
        </Text>
      </View>
      {onType ? <ScanButton kind="link" label="Type it in" onPress={onType} /> : null}
      <ActivityIndicator color={theme.colors.primaryLight} />
    </View>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  text: { ...sheet.statusText, color: theme.colors.textSecondary, fontSize: 13, lineHeight: 19 },
  dukeHint: { marginBottom: 10 },
  dukeThumb: { width: 84, height: 84 },
  dukeMeta: { justifyContent: 'space-between' },
  savedText: { textAlign: 'center', marginTop: 10 },
  photo: { alignItems: 'center' },
  addPhoto: { justifyContent: 'center' },
  photoImage: { width: 84, height: 84, borderRadius: 14, marginTop: 6 },
  dock: { width: '96%', maxWidth: 620, alignSelf: 'center', gap: 8 },
  reading: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52 },
  readingImage: { width: 52, height: 52, borderRadius: 14 },
})

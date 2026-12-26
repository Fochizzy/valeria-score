import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import {
  ActivityIndicator,
  ImageBackground,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'

import ValeriaHeader from '../../components/ValeriaHeader'
import { theme } from '../../constants/theme'
import { buildGuestScoreRoute } from '../../lib/guest-score-route'
import { subscribeToConnectivity } from '../../lib/connectivity'
import {
  buildAppJoinUrl,
  extractJoinCodeFromUrl,
  normalizeJoinCode,
  parseGuestEntryId,
} from '../../lib/join-links'
import {
  GUEST_NAME_MAX_LENGTH,
  rememberPendingJoinCode,
  type SeatProblem,
} from '../../lib/no-account'
import { joinTable } from '../../lib/no-account-client'
import { buildVictoryRoute } from '../../lib/victory-route'

const citizenBackdrop = require('../../assets/Citizen Backdrop.webp')

const SLOW_AFTER_MS = 5000
const GIVE_UP_AFTER_MS = 20000

// 'initial' lasts until the stored session has been checked. The static page
// is made in this phase and holds both the form and the spinner; the script
// in app/+html.tsx picks which one is visible.
type Phase =
  | { name: 'initial' }
  | { name: 'form' }
  | { name: 'joining' }
  | { name: 'code' }
  | { name: 'problem'; problem: SeatProblem; sessionId?: string }

const PROBLEM_COPY: Record<SeatProblem, { title: string; body: string }> = {
  'bad-code': {
    title: 'Incomplete Code',
    body: 'A join code has 6 letters and numbers. Scan the QR code again, or type the code.',
  },
  'not-found': {
    title: 'Game Not Found',
    body: 'No table has that code. Check it with the host, then try again.',
  },
  finished: {
    title: 'Game Finished',
    body: 'The scores for this game are final. Ask the host for the code of the new game.',
  },
  full: {
    title: 'Table Full',
    body: 'This table already has 5 players. Ask the host to free up a seat.',
  },
  offline: {
    title: "Can't Reach The Table",
    body: 'Check your connection, then try again.',
  },
  'guests-off': {
    title: 'Log In To Join',
    body: 'Joining without an account is off right now. Log in and you go straight to the table.',
  },
  busy: {
    title: 'Too Many Tries',
    body: 'Wait a few minutes, then try again.',
  },
  failed: {
    title: 'Unable To Join',
    body: 'Something went wrong. Please try again.',
  },
}

type JoinButton = { label: string; onPress: () => void; id?: string }

// The copy of the form that app/+html.tsx shows until this screen has loaded.
type JoinPageShell = {
  pending: 'join' | 'login' | null
  onAction: ((action: 'join' | 'login') => void) | null
  name: () => string
  showForm: () => void
  remove: () => void
}

const noSubscription = () => () => {}

function getPageShell(): JoinPageShell | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null
  return (window as unknown as { __joinPage?: JoinPageShell | null }).__joinPage ?? null
}

/**
 * Where the table QR code leads: https://<web origin>/join/ABC123 in a browser
 * or the app, or valeriascore://join/ABC123. A phone with a session is seated
 * at once. A signed-out one is asked for a first name and joins as a guest.
 * A link with ?guest=<entry id> opens that guest's seat instead, so the score
 * goes to the guest profile the host picked.
 */
export default function JoinByLinkScreen() {
  const params = useLocalSearchParams<{ code?: string; guest?: string }>()
  const joinCode = normalizeJoinCode(typeof params.code === 'string' ? params.code : '')

  // Read from the address in a browser: params may lag behind it on the static
  // page, and a guest's link must never seat the player themselves.
  const guestEntryId = parseGuestEntryId(
    Platform.OS === 'web' && typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('guest')
      : params.guest
  )

  const [phase, setPhase] = useState<Phase>({ name: 'initial' })
  const [name, setName] = useState('')
  const [typedCode, setTypedCode] = useState('')
  const [slow, setSlow] = useState(false)
  // True while the static page is made, and while React matches itself to it.
  const isStaticRender = useSyncExternalStore(noSubscription, () => false, () => Platform.OS === 'web')
  const [hasShell, setHasShell] = useState(() => getPageShell() !== null)

  const attemptRef = useRef(0)
  const busyRef = useRef(false)
  const doneRef = useRef(false)
  const guestNameRef = useRef<string | null>(null)
  const joinCodeRef = useRef(joinCode)
  const joinRef = useRef<(guestName: string | null) => Promise<void>>(async () => {})

  const join = useCallback(
    async (guestName: string | null) => {
      if (doneRef.current) return

      if (busyRef.current) {
        // A tap on Join while the stored session is still being checked:
        // keep the name, and join with it when the check ends.
        if (guestName !== null && guestNameRef.current === null) {
          guestNameRef.current = guestName
          setPhase({ name: 'joining' })
        }
        return
      }

      busyRef.current = true
      guestNameRef.current = guestName
      const attempt = ++attemptRef.current
      const isCurrent = () => attempt === attemptRef.current && !doneRef.current

      setSlow(false)
      if (guestName !== null) setPhase({ name: 'joining' })

      const slowTimer = setTimeout(() => {
        if (isCurrent()) setSlow(true)
      }, SLOW_AFTER_MS)

      // Stop waiting, but not listening: if this attempt still gets through,
      // the player is seated.
      const giveUpTimer = setTimeout(() => {
        if (!isCurrent()) return
        busyRef.current = false
        setPhase({ name: 'problem', problem: 'offline' })
      }, GIVE_UP_AFTER_MS)

      const result = await joinTable(joinCode, guestName, guestEntryId)

      clearTimeout(slowTimer)
      clearTimeout(giveUpTimer)

      if (doneRef.current || joinCode !== joinCodeRef.current) return

      if (result.status === 'seated') {
        doneRef.current = true
        if (result.guest) {
          router.replace(
            buildGuestScoreRoute({
              sessionId: result.session.id,
              joinCode: result.session.join_code,
              guestName: result.guest.name,
              guestProfileId: result.guest.profileId,
              guestEntryId: result.guest.entryId,
            })
          )
          return
        }
        router.replace({
          pathname: '/score',
          params: {
            sessionId: result.session.id,
            joinCode: result.session.join_code,
          },
        })
        return
      }

      if (!isCurrent()) return
      busyRef.current = false

      if (result.status === 'needs-name') {
        if (guestName === null && guestNameRef.current !== null) {
          void joinRef.current(guestNameRef.current)
          return
        }
        setPhase({ name: 'form' })
      } else if (result.status === 'finished') {
        setPhase({ name: 'problem', problem: 'finished', sessionId: result.session?.id })
      } else {
        if (result.message) console.warn('Joining the table failed:', result.message)
        setPhase({ name: 'problem', problem: result.problem })
      }
    },
    [guestEntryId, joinCode]
  )

  const goToAccount = useCallback(
    (pathname: '/login' | '/create-user') => {
      getPageShell()?.remove()
      setHasShell(false)
      if (joinCode.length === 6) rememberPendingJoinCode(joinCode)
      router.push(pathname)
    },
    [joinCode]
  )

  useEffect(() => {
    // Another code may be scanned while this screen is open (in the app).
    joinCodeRef.current = joinCode
    joinRef.current = join
    busyRef.current = false

    const shell = getPageShell()
    let guestName: string | null = null

    if (shell) {
      shell.onAction = (action) => {
        if (action === 'login') goToAccount('/login')
        else void join(shell.name())
      }

      if (shell.pending === 'login') {
        goToAccount('/login')
        return
      }
      if (shell.pending === 'join') guestName = shell.name()
    }

    // Most players land here next, so fetch it while they type.
    if (Platform.OS === 'web') import('../score').catch(() => {})

    void join(guestName)
  }, [goToAccount, join, joinCode])

  // The page's own form stays while the player may be typing in it. After
  // that, and whenever this screen goes away, this screen draws everything.
  const phaseName = phase.name

  useEffect(() => {
    const shell = getPageShell()
    if (!shell || phaseName === 'initial') return

    if (phaseName === 'form') {
      shell.showForm()
      return
    }

    setName(shell.name())
    shell.remove()
    setHasShell(false)
  }, [phaseName])

  useEffect(() => () => getPageShell()?.remove(), [])

  // A screen that is gone must not navigate or restart anything.
  useEffect(() => {
    doneRef.current = false
    return () => {
      doneRef.current = true
    }
  }, [])

  const retry = useCallback(() => {
    if (busyRef.current) return
    setPhase({ name: 'joining' })
    void join(guestNameRef.current)
  }, [join])

  // The typed code, or a pasted table link, is joined right here.
  const joinTypedCode = useCallback(() => {
    if (typedCode.length !== 6) return
    setTypedCode('')

    if (typedCode === joinCode) {
      retry()
      return
    }

    setPhase({ name: 'joining' })
    router.replace({ pathname: '/join/[code]', params: { code: typedCode } })
  }, [joinCode, retry, typedCode])

  const isOffline = phase.name === 'problem' && phase.problem === 'offline'

  // Try again without a tap once the connection is back.
  useEffect(() => {
    if (!isOffline) return

    if (Platform.OS === 'web') {
      window.addEventListener('online', retry)
      return () => window.removeEventListener('online', retry)
    }

    let wasOffline = false

    return subscribeToConnectivity((online) => {
      if (!online) wasOffline = true
      else if (wasOffline) retry()
    })
  }, [isOffline, retry])

  const isInitial = phase.name === 'initial'
  const isStaticPage = isInitial && isStaticRender
  const showForm = isStaticPage || (phase.name === 'form' && !hasShell)
  const showWait = phase.name === 'joining' || isInitial

  return (
    <ImageBackground
      // The backdrop waits until the page works, so it never delays joining.
      source={isStaticPage ? undefined : citizenBackdrop}
      style={styles.pageBackground}
      resizeMode="cover"
    >
      <View style={styles.pageScrim}>
        {showForm || phase.name === 'problem' || phase.name === 'code' ? (
          <ScrollView
            nativeID={isStaticPage ? 'join-form' : undefined}
            style={styles.container}
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View nativeID="join-header">
              <ValeriaHeader
                compact
                title="Join Game"
                subtitle={isInitial || joinCode.length !== 6 ? ' ' : `Table ${joinCode}`}
              />
            </View>

            {phase.name === 'problem'
              ? renderProblem(phase.problem, phase.sessionId)
              : phase.name === 'code'
                ? renderCodeEntry()
                : renderForm()}
          </ScrollView>
        ) : null}

        {showWait ? (
          <View
            nativeID={isStaticPage ? 'join-wait' : undefined}
            style={styles.wait}
            accessibilityLiveRegion="polite"
          >
            <ActivityIndicator color={theme.colors.accent} size="large" />
            <Text style={styles.waitText}>
              {slow ? 'Slow connection. Still joining...' : 'Joining the table...'}
            </Text>
          </View>
        ) : null}
      </View>
    </ImageBackground>
  )

  function renderForm() {
    return (
      <>
        <View style={styles.heroCard}>
          <Text style={styles.kicker}>Session Entry</Text>
          <Text style={styles.heroTitle}>Join The Table</Text>
          <Text style={styles.heroSubtitle}>No app or account needed.</Text>
        </View>

        <View style={styles.formCard}>
          <Text style={styles.label}>First Name</Text>

          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="Enter your first name"
            placeholderTextColor="#8E7FA8"
            accessibilityLabel="First name"
            autoCapitalize="words"
            autoComplete="given-name"
            textContentType="givenName"
            autoCorrect={false}
            maxLength={GUEST_NAME_MAX_LENGTH}
            enterKeyHint="go"
            onSubmitEditing={() => void join(name)}
            style={styles.input}
          />

          <Text style={styles.qrHint}>You can leave the name blank.</Text>

          {renderButtons(
            { label: 'Join Game', onPress: () => void join(name), id: 'join-submit' },
            { label: 'Log In', onPress: () => goToAccount('/login'), id: 'join-login' }
          )}

          {Platform.OS === 'web' ? (
            <Pressable
              nativeID="join-app"
              style={styles.openApp}
              onPress={() => window.location.assign(buildAppJoinUrl(joinCode))}
              accessibilityRole="button"
            >
              <Text style={styles.openAppText}>Have the app? Open it</Text>
            </Pressable>
          ) : null}
        </View>
      </>
    )
  }

  function renderCodeEntry() {
    return (
      <View style={styles.formCard}>
        <Text style={styles.label}>Join Code</Text>

        <TextInput
          value={typedCode}
          onChangeText={(value) =>
            setTypedCode(extractJoinCodeFromUrl(value) ?? normalizeJoinCode(value))
          }
          placeholder="Enter code"
          placeholderTextColor="#8E7FA8"
          accessibilityLabel="Join code"
          autoCapitalize="characters"
          autoComplete="off"
          autoCorrect={false}
          autoFocus
          enterKeyHint="go"
          onSubmitEditing={joinTypedCode}
          style={styles.input}
        />

        <Text style={styles.qrHint}>The host sees the 6-character code under the QR code.</Text>

        {renderButtons({ label: 'Join Game', onPress: joinTypedCode })}
      </View>
    )
  }

  function renderProblem(problem: SeatProblem, sessionId?: string) {
    const enterCode = { label: 'Enter Code', onPress: () => setPhase({ name: 'code' }) }
    const tryAgain = { label: 'Try Again', onPress: retry }

    const buttons: [JoinButton, JoinButton?] =
      problem === 'bad-code' || problem === 'not-found'
        ? [enterCode]
        : problem === 'finished'
          ? sessionId
            ? [
                {
                  label: 'See Results',
                  onPress: () => router.replace(buildVictoryRoute(sessionId, joinCode) as never),
                },
                enterCode,
              ]
            : [enterCode]
          : problem === 'guests-off'
            ? [
                { label: 'Log In', onPress: () => goToAccount('/login') },
                { label: 'Sign Up', onPress: () => goToAccount('/create-user') },
              ]
            : [tryAgain, enterCode]

    return (
      <View style={styles.formCard} accessibilityRole="alert">
        <Text style={styles.heroTitle}>{PROBLEM_COPY[problem].title}</Text>
        <Text style={styles.heroSubtitle}>{PROBLEM_COPY[problem].body}</Text>
        {renderButtons(...buttons)}
      </View>
    )
  }

  function renderButtons(primary: JoinButton, secondary?: JoinButton) {
    return (
      <View style={styles.buttonRow}>
        {secondary ? (
          <Pressable
            nativeID={secondary.id}
            style={styles.secondaryButton}
            onPress={secondary.onPress}
            accessibilityRole="button"
          >
            <Text style={styles.secondaryButtonText}>{secondary.label}</Text>
          </Pressable>
        ) : null}

        <Pressable
          nativeID={primary.id}
          style={styles.primaryButton}
          onPress={primary.onPress}
          accessibilityRole="button"
        >
          <Text style={styles.primaryButtonText}>{primary.label}</Text>
        </Pressable>
      </View>
    )
  }
}

// Same look as app/join-game.tsx.
const styles = StyleSheet.create({
  pageBackground: {
    flex: 1,
    backgroundColor: '#120F1C',
  },
  pageScrim: {
    flex: 1,
    backgroundColor: 'rgba(10, 15, 30, 0.76)',
  },
  container: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  content: {
    padding: 12,
    paddingBottom: 24,
  },
  heroCard: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#302544',
    marginBottom: 12,
    backgroundColor: 'rgba(26, 22, 40, 0.68)',
    padding: 14,
  },
  kicker: {
    color: '#CDBDFA',
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginBottom: 6,
  },
  heroTitle: {
    ...theme.typography.headline,
    fontSize: 24,
    marginBottom: 6,
  },
  heroSubtitle: {
    color: '#D7CAEF',
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '700',
  },
  formCard: {
    backgroundColor: 'rgba(26, 22, 40, 0.68)',
    borderWidth: 1,
    borderColor: '#302544',
    borderRadius: 18,
    padding: 12,
  },
  label: {
    color: '#F4EEFF',
    fontSize: 14,
    fontWeight: '800',
    marginBottom: 8,
  },
  input: {
    backgroundColor: '#221C33',
    color: '#F4EEFF',
    borderWidth: 1,
    borderColor: '#3C3054',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'center',
  },
  qrHint: {
    color: '#A493C8',
    fontSize: 12,
    fontWeight: '600',
    marginTop: 8,
    textAlign: 'center',
  },
  buttonRow: {
    marginTop: 12,
    flexDirection: 'row',
    gap: 10,
  },
  primaryButton: {
    flex: 1,
    backgroundColor: '#E7DDFF',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButtonText: {
    color: '#120F1C',
    fontSize: 14,
    fontWeight: '800',
  },
  secondaryButton: {
    width: 96,
    backgroundColor: '#221C33',
    borderWidth: 1,
    borderColor: '#3C3054',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryButtonText: {
    color: '#F4EEFF',
    fontSize: 14,
    fontWeight: '700',
  },
  openApp: {
    minHeight: 44,
    marginTop: 4,
    marginBottom: -8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  openAppText: {
    color: '#CDBDFA',
    fontSize: 13,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
  wait: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing.md,
  },
  waitText: {
    color: theme.colors.textSecondary,
    fontSize: 14,
    fontWeight: '700',
  },
})

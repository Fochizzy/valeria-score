import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AppState } from 'react-native'
import { cards, type StatKey } from '../../data/cards'
import { subscribeToConnectivity } from '../../lib/connectivity'
import {
  acceptAllChecks,
  applyCheckAnswer,
  detectDuke,
  removeReading,
  toScoreSuggestion,
} from '../../lib/scan'
import { pickPhotos, takeHandedOverPhotos } from '../../lib/scan/camera'
import { readTableau, ScanError } from '../../lib/scan/client'
import { hasPhotoPermission, rememberPhotoPermission } from '../../lib/scan/photo-permission'
import { photoQueue } from '../../lib/scan/photo-queue'
import { PHOTO_LIMITS } from '../../lib/scan/photo-size'
import { preparePhoto } from '../../lib/scan/prepare-photo'
import {
  createEmptyScanSession,
  getUnreadPhotos,
  type LoadedPhoto,
  type ScanSession,
} from '../../lib/scan/queue'
import { buildScanReview } from '../../lib/scan/review'
import type { CheckAnswer, PhotoReading } from '../../lib/scan/types'
import { offlineRecheckDelayMs } from '../../lib/score-screen-state'

type Session = Omit<ScanSession, 'photos'> & { photos: LoadedPhoto[] }

export type ScanProblem = {
  code: string
  message: string
  canRetry: boolean
}

export type ScanProgress = { step: 'preparing' | 'reading'; startedAt: number }

const findDuke = (slug: string | null) => cards.find((card) => card.slug === slug) ?? null

/**
 * Everything one player's scan consists of: photos, what was read, answers
 * and typed numbers. Kept on the device after every change.
 */
export function useScanSession({
  seatKey,
  sessionId,
  initialDuke,
}: {
  seatKey: string
  sessionId: string
  initialDuke: string | null
}) {
  const [session, setSession] = useState<Session>(() => ({
    ...createEmptyScanSession(initialDuke),
    photos: [],
  }))
  const [isLoaded, setIsLoaded] = useState(false)
  const [isTyping, setIsTyping] = useState(false)
  // Null until the device has answered: no photo leaves before it is true.
  const [mayRead, setMayRead] = useState<boolean | null>(null)
  const [progress, setProgress] = useState<ScanProgress | null>(null)
  const [problem, setProblem] = useState<ScanProblem | null>(null)
  const [history, setHistory] = useState<Session[]>([])
  const [offlineRetries, setOfflineRetries] = useState(0)
  const abortRef = useRef<AbortController | null>(null)
  const isClosedRef = useRef(false)
  const doneRef = useRef(false)

  const { photos, readings, answers, entered, dukeConfirmed } = session
  const detectedDuke = useMemo(() => detectDuke(readings), [readings])
  const duke = findDuke(session.dukeSlug ?? (detectedDuke?.certain ? detectedDuke.slug : null))
  const suggestion = useMemo(
    () => (duke && readings.length > 0 ? toScoreSuggestion(readings, duke.slug, answers) : null),
    [answers, duke, readings]
  )
  const unreadCount = getUnreadPhotos(session).length
  const review = buildScanReview({
    duke,
    dukeConfirmed,
    detectedDuke,
    suggestion,
    entered,
    isWaiting: unreadCount > 0 || progress !== null,
    isTyping,
  })

  /** Changes the player can take back with Undo. */
  const change = useCallback(
    (changes: Partial<Session>) => {
      setHistory((current) => [...current.slice(-19), session])
      setSession((current) => ({ ...current, ...changes }))
    },
    [session]
  )

  const addPhotos = useCallback(async (uris: string[]) => {
    setProblem(null)
    setProgress({ step: 'preparing', startedAt: Date.now() })
    try {
      for (const uri of uris) {
        const photo = await photoQueue.addPhoto(await preparePhoto(uri))
        if (isClosedRef.current) return
        setSession((current) => ({ ...current, photos: [...current.photos, photo] }))
      }
      // Undo goes back over answers, not over photos.
      setHistory([])
    } catch (error) {
      console.warn('Could not open a card photo.', error)
      setProblem({
        code: 'bad_photo',
        message: 'This photo could not be opened. Take another one.',
        canRetry: false,
      })
    } finally {
      setProgress(null)
    }
  }, [])

  // Back to where this player stopped, plus photos just taken elsewhere.
  useEffect(() => {
    isClosedRef.current = false
    let cancelled = false

    void (async () => {
      const [kept, isAllowed] = await Promise.all([photoQueue.load(seatKey), hasPhotoPermission()])
      if (cancelled) return
      setMayRead(isAllowed)
      if (kept) {
        setSession({
          ...kept.session,
          photos: kept.photos,
          dukeSlug: kept.session.dukeSlug ?? initialDuke,
        })
      }
      setIsLoaded(true)
      const uris = takeHandedOverPhotos(seatKey)
      if (uris.length > 0) void addPhotos(uris)
      void photoQueue.prune()
    })()

    return () => {
      cancelled = true
      isClosedRef.current = true
      abortRef.current?.abort()
    }
    // Once per seat: the screen is remounted for another player.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seatKey])

  useEffect(() => {
    if (!isLoaded || doneRef.current) return
    if (photos.length === 0 && Object.keys(entered).length === 0) return
    void photoQueue.save(seatKey, session)
  }, [entered, isLoaded, photos.length, seatKey, session])

  const read = useCallback(
    async (unread: LoadedPhoto[]) => {
      const controller = new AbortController()
      abortRef.current = controller
      setProblem(null)
      setProgress({ step: 'reading', startedAt: Date.now() })

      try {
        const next: PhotoReading[] = await readTableau({
          sessionId,
          photos: unread.map(({ base64 }) => ({ base64, mediaType: PHOTO_LIMITS.mediaType })),
          signal: controller.signal,
        })
        if (controller.signal.aborted) return
        setOfflineRetries(0)
        setHistory([])
        setSession((current) => ({ ...current, readings: [...current.readings, ...next] }))
      } catch (error) {
        if (controller.signal.aborted) return
        const known = error instanceof ScanError ? error : null
        if (!known) console.warn('Could not read the card photo.', error)
        setProblem({
          code: known?.code ?? 'reader_failed',
          message: known?.message ?? 'The photo could not be read. Try again.',
          canRetry: known?.canRetry ?? true,
        })
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null
          setProgress(null)
        }
      }
    },
    [sessionId]
  )

  useEffect(() => {
    if (!isLoaded || !mayRead || progress || problem || unreadCount === 0) return
    void read(getUnreadPhotos(session).slice(0, PHOTO_LIMITS.maxPhotosPerRequest))
  }, [isLoaded, mayRead, problem, progress, read, session, unreadCount])

  // A photo taken offline is read as soon as the connection is back. The
  // phone does not always notice that, so also look again now and then.
  const isOffline = problem?.code === 'offline'
  useEffect(() => {
    if (!isOffline) return
    const retry = () => setProblem(null)
    const timer = setTimeout(() => {
      setOfflineRetries((current) => current + 1)
      retry()
    }, offlineRecheckDelayMs(offlineRetries))
    let wasOnline: boolean | null = null
    const stop = subscribeToConnectivity((online) => {
      if (online && wasOnline === false) retry()
      wasOnline = online
    })
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') retry()
    })
    return () => {
      clearTimeout(timer)
      stop()
      appState.remove()
    }
  }, [isOffline, offlineRetries])

  const removePhoto = useCallback((index: number) => {
    abortRef.current?.abort()
    abortRef.current = null
    setProgress(null)
    setProblem(null)
    setHistory([])
    setSession((current) => {
      const removed = current.photos[index]
      if (removed) void photoQueue.removePhoto(removed)
      const rest = current.photos.filter((_, item) => item !== index)
      if (index >= current.readings.length) return { ...current, photos: rest }

      // Any duke works here: only the photos and answers are taken over.
      const next = removeReading(
        toScoreSuggestion(
          current.readings,
          current.dukeSlug ?? cards[0].slug,
          current.answers
        ),
        index
      )
      return { ...current, photos: rest, readings: next.readings, answers: next.answers }
    })
  }, [])

  /** Opens the camera; with `replace`, the new photo takes that one's place. */
  const takePhoto = useCallback(
    async (source: 'camera' | 'library', replace?: number) => {
      const picked = await pickPhotos(source)
      if (picked.type === 'canceled') return
      if (picked.type === 'failed') {
        setProblem({ code: 'camera', message: picked.message, canRetry: false })
        return
      }
      setIsTyping(false)
      if (replace !== undefined) removePhoto(replace)
      await addPhotos(picked.uris)
    },
    [addPhotos, removePhoto]
  )

  return {
    isLoaded,
    session,
    duke,
    suggestion,
    review,
    progress,
    problem,
    unreadCount,
    isTyping,
    needsPermission: mayRead === false && unreadCount > 0 && progress === null,
    allowPhotos: () => {
      setMayRead(true)
      void rememberPhotoPermission()
    },
    /** Nothing is sent, and the pictures are deleted from this device. */
    declinePhotos: () => {
      setIsTyping(true)
      for (let index = photos.length - 1; index >= readings.length; index--) removePhoto(index)
    },
    canUndo: history.length > 0,
    takePhoto,
    removePhoto,
    retry: () => setProblem(null),
    dismissProblem: () => setProblem(null),
    startTyping: () => setIsTyping(true),
    pickDuke: (slug: string) => change({ dukeSlug: slug, dukeConfirmed: true }),
    enter: (key: StatKey, value: number) => change({ entered: { ...entered, [key]: value } }),
    enterZero: (keys: StatKey[]) =>
      change({ entered: { ...entered, ...Object.fromEntries(keys.map((key) => [key, 0])) } }),
    answer: (checkId: string, answer: CheckAnswer) => {
      if (suggestion) change({ answers: applyCheckAnswer(suggestion, checkId, answer).answers })
    },
    acceptAll: () => {
      if (suggestion) change({ answers: acceptAllChecks(suggestion).answers })
    },
    undo: () => {
      const previous = history.at(-1)
      if (!previous) return
      setHistory(history.slice(0, -1))
      setSession(previous)
    },
    /** The score is saved: the photos have done their job. */
    finish: async () => {
      doneRef.current = true
      abortRef.current?.abort()
      await photoQueue.clear(seatKey)
    },
  }
}

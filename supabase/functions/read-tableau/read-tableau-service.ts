import { readImageInfo } from '../_shared/tableau/image.ts'
import type { ModelPhoto, ReaderEffort } from '../_shared/tableau/prompt.ts'
import {
  DEFAULT_EFFORT,
  DEFAULT_MODEL,
  DEFAULT_PASSES,
  UnusableOutputError,
} from '../_shared/tableau/read-photo.ts'
import type { ReaderSettings } from '../_shared/tableau/read-photo.ts'
import type { PhotoReading } from '../_shared/tableau/types.ts'
import { unreadablePhoto } from '../_shared/tableau/validate.ts'

export const MAX_PHOTOS = 4
export const MAX_PHOTO_BYTES = 4 * 1024 * 1024
/** Base64 is a third larger than the bytes; the rest is room for the JSON. */
export const MAX_BODY_BYTES = Math.ceil((MAX_PHOTOS * MAX_PHOTO_BYTES * 4) / 3) + 64 * 1024
const MIN_EDGE = 200
const MAX_EDGE = 8000

/** Codes the app acts on. Keep in step with lib/scan/errors.ts. */
export type ReadErrorCode =
  | 'bad_request'
  | 'not_signed_in'
  | 'not_at_table'
  | 'bad_photo'
  | 'photo_too_large'
  | 'too_many_photos'
  | 'user_limit'
  | 'session_limit'
  | 'app_limit'
  | 'not_configured'
  | 'busy'
  | 'timeout'
  | 'reader_failed'

const STATUS: Record<ReadErrorCode, number> = {
  bad_request: 400,
  not_signed_in: 401,
  not_at_table: 403,
  bad_photo: 422,
  photo_too_large: 413,
  too_many_photos: 422,
  user_limit: 429,
  session_limit: 429,
  app_limit: 429,
  not_configured: 503,
  busy: 503,
  timeout: 504,
  reader_failed: 502,
}

export class ReadError extends Error {
  code: ReadErrorCode
  retryAfterSeconds: number | null

  constructor(code: ReadErrorCode, message: string, retryAfterSeconds: number | null = null) {
    super(message)
    this.code = code
    this.retryAfterSeconds = retryAfterSeconds
  }
}

export type ReaderConfig = {
  apiKey: string | null
  reader: ReaderSettings
  timeoutMs: number
  /** Photos in any 24 hours. */
  limits: { user: number; session: number; app: number }
}

const EFFORTS: readonly ReaderEffort[] = ['low', 'medium', 'high', 'xhigh', 'max']

export function readConfig(env: (name: string) => string | undefined): ReaderConfig {
  const text = (name: string) => env(name)?.trim() || null
  const number = (name: string, fallback: number, min: number, max: number) => {
    const value = Number(text(name) ?? NaN)
    return Number.isInteger(value) && value >= min && value <= max ? value : fallback
  }
  const effort = text('READ_TABLEAU_EFFORT') as ReaderEffort | null

  return {
    apiKey: text('ANTHROPIC_API_KEY'),
    reader: {
      model: text('READ_TABLEAU_MODEL') ?? DEFAULT_MODEL,
      secondModel: text('READ_TABLEAU_SECOND_MODEL'),
      effort: effort && EFFORTS.includes(effort) ? effort : DEFAULT_EFFORT,
      passes: number('READ_TABLEAU_PASSES', DEFAULT_PASSES, 1, 2) === 1 ? 1 : 2,
    },
    timeoutMs: number('READ_TABLEAU_TIMEOUT_MS', 50_000, 5_000, 120_000),
    limits: {
      user: number('READ_TABLEAU_USER_LIMIT', 24, 0, 10_000),
      session: number('READ_TABLEAU_SESSION_LIMIT', 48, 0, 10_000),
      app: number('READ_TABLEAU_APP_LIMIT', 150, 0, 1_000_000),
    },
  }
}

export type ClaimResult = {
  allowed: boolean
  reason: 'user' | 'session' | 'app' | null
  retryAfterSeconds: number | null
}

export type ReadTableauDeps = {
  config: ReaderConfig
  /** The caller's id, or null when the token is not valid. */
  getUserId: () => Promise<string | null>
  /** can_access_game_session, called as the caller. */
  canAccessSession: (sessionId: string) => Promise<boolean>
  /** Null when the usage table or function is not there yet. */
  claim: (args: {
    userId: string
    sessionId: string
    photos: number
  }) => Promise<ClaimResult | null>
  readPhoto: (photo: ModelPhoto, signal: AbortSignal) => Promise<PhotoReading>
  /** Never gets photos or what is in them. */
  log: (entry: Record<string, unknown>) => void
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const asRecord = (value: unknown) =>
  (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>

function decodePhoto(value: unknown): ModelPhoto {
  const { base64 } = asRecord(value)
  if (typeof base64 !== 'string' || base64 === '') {
    throw new ReadError('bad_photo', 'A photo is missing or empty.')
  }
  if (base64.length > Math.ceil(MAX_PHOTO_BYTES / 3) * 4) {
    throw new ReadError('photo_too_large', 'A photo is larger than 4 MB.')
  }

  let bytes: Uint8Array
  try {
    bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
  } catch {
    throw new ReadError('bad_photo', 'A photo is not valid base64.')
  }
  // The type comes from the bytes: what the caller calls it does not matter.
  const info = readImageInfo(bytes)
  if (!info) throw new ReadError('bad_photo', 'Photos must be JPEG, PNG or WebP.')
  if (Math.min(info.width, info.height) < MIN_EDGE) {
    throw new ReadError('bad_photo', 'A photo is too small to read.')
  }
  if (Math.max(info.width, info.height) > MAX_EDGE) {
    throw new ReadError('photo_too_large', 'A photo has more than 8000 pixels on one side.')
  }
  return { base64, mediaType: info.mediaType, width: info.width, height: info.height }
}

export function parseRequestBody(body: unknown): { sessionId: string; photos: ModelPhoto[] } {
  const { sessionId, photos } = asRecord(body)
  if (typeof sessionId !== 'string' || !UUID.test(sessionId)) {
    throw new ReadError('bad_request', 'Missing or invalid sessionId.')
  }
  if (!Array.isArray(photos) || photos.length === 0) {
    throw new ReadError('bad_request', 'Send at least one photo.')
  }
  if (photos.length > MAX_PHOTOS) {
    throw new ReadError('too_many_photos', `Send at most ${MAX_PHOTOS} photos at a time.`)
  }
  return { sessionId, photos: photos.map(decodePhoto) }
}

/** What went wrong at the model, as a code for the app. */
export function toReadError(error: unknown, timedOut: boolean): ReadError {
  if (error instanceof ReadError) return error
  if (timedOut) return new ReadError('timeout', 'Reading the photo took too long. Try again.')
  if (error instanceof UnusableOutputError) {
    return new ReadError('reader_failed', 'The photo could not be read. Try again.')
  }
  const { status } = asRecord(error)
  // The key or the account is the problem: trying again does not help.
  if (status === 401 || status === 402 || status === 403 || status === 404) {
    return new ReadError('not_configured', 'Photo scoring is not set up.')
  }
  if (status === 400 || status === 413) {
    return new ReadError('reader_failed', 'The photo could not be read. Try again.')
  }
  return new ReadError('busy', 'Photo scoring is busy. Try again in a minute.', 60)
}

const LIMIT_MESSAGES = {
  user: 'You have used all your photo scans for today.',
  session: 'This table has used all its photo scans for today.',
  app: 'Photo scoring has reached its limit for today.',
}

export async function readTableau(
  readBody: () => Promise<unknown>,
  deps: ReadTableauDeps
): Promise<{ readings: PhotoReading[] }> {
  const { config } = deps
  const userId = await deps.getUserId()
  if (!userId) throw new ReadError('not_signed_in', 'Sign in or join a table first.')
  if (!config.apiKey) throw new ReadError('not_configured', 'Photo scoring is not set up.')

  const { sessionId, photos } = parseRequestBody(await readBody())
  if (!(await deps.canAccessSession(sessionId))) {
    throw new ReadError('not_at_table', 'You are not at this table.')
  }

  // Claimed before the model is called, so parallel requests cannot pass a
  // limit together, and failed reads count too: they also cost money.
  const claim = await deps.claim({ userId, sessionId, photos: photos.length })
  if (!claim) throw new ReadError('not_configured', 'Photo scoring is not set up.')
  if (!claim.allowed) {
    const reason = claim.reason ?? 'app'
    throw new ReadError(`${reason}_limit`, LIMIT_MESSAGES[reason], claim.retryAfterSeconds)
  }

  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(), config.timeoutMs)
  const started = Date.now()
  try {
    const results = await Promise.allSettled(
      photos.map((photo) => deps.readPhoto(photo, abort.signal))
    )
    const errors = results.flatMap((result) =>
      result.status === 'rejected' ? [toReadError(result.reason, abort.signal.aborted)] : []
    )
    deps.log({
      event: 'read_tableau',
      photos: photos.length,
      failed: errors.map(({ code }) => code),
      ms: Date.now() - started,
    })
    if (errors.length === photos.length) throw errors[0]

    // One failed photo does not throw away the others: it asks for a retake.
    return {
      readings: results.map((result) =>
        result.status === 'fulfilled' ? result.value : unreadablePhoto()
      ),
    }
  } finally {
    clearTimeout(timer)
  }
}

export function errorResponse(error: unknown) {
  const { code, message, retryAfterSeconds } =
    error instanceof ReadError
      ? error
      : new ReadError('busy', 'Photo scoring is not available right now.', 60)
  return { status: STATUS[code], body: { error: { code, message, retryAfterSeconds } } }
}

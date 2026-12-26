import type { PhotoReading } from './types.ts'

/** Server codes (see read-tableau-service.ts) plus 'offline' and 'canceled'. */
export type ScanErrorCode =
  | 'not_signed_in' // sign in or join again
  | 'not_at_table' // the player has left this game
  | 'bad_photo' // not an image, or too small: take another one
  | 'photo_too_large' // scale it down (targetPhotoSize) and send again
  | 'too_many_photos' // send fewer at a time
  | 'user_limit' // this player is out of scans for today: enter by hand
  | 'session_limit' // this table is
  | 'app_limit' // everyone is
  | 'not_configured' // photo scoring is switched off: hide it, enter by hand
  | 'busy' // try again in a minute
  | 'timeout' // try again
  | 'reader_failed' // try again, or take a better photo
  | 'offline' // no connection
  | 'canceled' // stopped by the player

const SERVER_CODES: ReadonlySet<string> = new Set([
  'not_signed_in',
  'not_at_table',
  'bad_photo',
  'photo_too_large',
  'too_many_photos',
  'user_limit',
  'session_limit',
  'app_limit',
  'not_configured',
  'busy',
  'timeout',
  'reader_failed',
])

export class ScanError extends Error {
  code: ScanErrorCode
  retryAfterSeconds: number | null

  constructor(code: ScanErrorCode, message: string, retryAfterSeconds: number | null = null) {
    super(message)
    this.name = 'ScanError'
    this.code = code
    this.retryAfterSeconds = retryAfterSeconds
  }

  /** True when sending the same photos again can work. */
  get canRetry() {
    return ['busy', 'timeout', 'reader_failed', 'offline', 'canceled'].includes(this.code)
  }
}

type InvokeError = { name?: string; context?: unknown }

/** The error of `supabase.functions.invoke` as a ScanError. */
export async function toScanError(error: InvokeError): Promise<ScanError> {
  if (error.name === 'FunctionsFetchError') {
    return new ScanError('offline', 'No connection. Your photos are kept; try again.')
  }
  const response = error.context as Partial<Response> | undefined
  const body = await Promise.resolve(response?.json?.()).catch(() => null)
  const detail = body?.error
  if (detail && typeof detail.code === 'string' && SERVER_CODES.has(detail.code)) {
    return new ScanError(
      detail.code,
      typeof detail.message === 'string' ? detail.message : 'The photo could not be read.',
      typeof detail.retryAfterSeconds === 'number' ? detail.retryAfterSeconds : null
    )
  }
  // The function itself is not deployed.
  if (response?.status === 404) {
    return new ScanError('not_configured', 'Photo scoring is not set up.')
  }
  if (response?.status === 401) {
    return new ScanError('not_signed_in', 'Sign in or join a table first.')
  }
  return new ScanError('busy', 'Photo scoring is not available right now. Try again.', 60)
}

const isReading = (value: unknown): value is PhotoReading => {
  const reading = value as Partial<PhotoReading> | null
  return typeof reading === 'object' && Array.isArray(reading?.cards) && !!reading?.tokens
}

export function readingsFrom(data: unknown, photos: number): PhotoReading[] {
  const readings = (data as { readings?: unknown } | null)?.readings
  if (!Array.isArray(readings) || readings.length !== photos || !readings.every(isReading)) {
    throw new ScanError('reader_failed', 'The photo could not be read. Try again.')
  }
  return readings
}

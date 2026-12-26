import { supabase } from '../supabase'
import { readingsFrom, ScanError, toScanError } from './errors.ts'
import type { PhotoReading, ScanPhoto } from './types.ts'

export { ScanError } from './errors.ts'
export type { ScanErrorCode } from './errors.ts'

/** Longer than the server's own limit, so that its answer comes first. */
const CLIENT_TIMEOUT_MS = 65_000

/**
 * Reads photos of one player's area. The readings are in the order of the
 * photos. Rejects with a ScanError.
 */
export async function readTableau({
  sessionId,
  photos,
  signal,
}: {
  sessionId: string
  photos: ScanPhoto[]
  signal?: AbortSignal
}): Promise<PhotoReading[]> {
  const abort = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    abort.abort()
  }, CLIENT_TIMEOUT_MS)
  const cancel = () => abort.abort()
  signal?.addEventListener('abort', cancel)
  if (signal?.aborted) cancel()

  try {
    const { data, error } = await supabase.functions.invoke('read-tableau', {
      body: { sessionId, photos },
      signal: abort.signal,
    })
    if (timedOut) throw new ScanError('timeout', 'Reading the photo took too long. Try again.')
    if (signal?.aborted) throw new ScanError('canceled', 'Stopped.')
    if (error) throw await toScanError(error)
    return readingsFrom(data, photos.length)
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', cancel)
  }
}

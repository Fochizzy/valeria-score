import type { StatKey } from '../../data/cards.ts'
import type { CheckAnswer, PhotoReading } from './types.ts'

// The photos of one player's cards, from the shutter to a saved score. All of
// it is kept on the device, so a photo taken offline is read later and an app
// that closes half way picks up where it stopped.

export type KeptPhoto = {
  id: string
  takenAt: string
  width: number
  height: number
}

export type ScanSession = {
  photos: KeptPhoto[]
  dukeSlug: string | null
  /** The player chose this duke here, whatever the photo shows. */
  dukeConfirmed: boolean
  /** One per photo that was read, in order. Later photos still wait. */
  readings: PhotoReading[]
  answers: Record<string, CheckAnswer>
  /** Numbers the player entered or corrected. They win over the photo. */
  entered: Partial<Record<StatKey, number>>
}

export type LoadedPhoto = KeptPhoto & {
  base64: string
  uri: string
  /** False when the device could not store it: it is lost if the app closes. */
  stored: boolean
}

export type PhotoQueueDeps = {
  storage: {
    getItem: (key: string) => Promise<string | null>
    setItem: (key: string, value: string) => Promise<void>
    removeItem: (key: string) => Promise<void>
    getAllKeys: () => Promise<readonly string[]>
  }
  files: {
    save: (id: string, base64: string) => Promise<string>
    load: (id: string) => Promise<{ base64: string; uri: string } | null>
    remove: (id: string) => Promise<void>
  }
  now?: () => number
}

const PREFIX = 'scan-session/v1:'
/** A table that never came back to its photos does not need them anymore. */
export const KEEP_PHOTOS_MS = 14 * 24 * 60 * 60 * 1000

export function createEmptyScanSession(dukeSlug: string | null = null): ScanSession {
  return { photos: [], dukeSlug, dukeConfirmed: false, readings: [], answers: {}, entered: {} }
}

export function parseScanSession(raw: string | null): ScanSession | null {
  if (!raw) return null
  try {
    const value = JSON.parse(raw) as Partial<ScanSession> | null
    if (!Array.isArray(value?.photos)) return null
    return {
      photos: value.photos,
      dukeSlug: value.dukeSlug ?? null,
      dukeConfirmed: value.dukeConfirmed === true,
      readings: Array.isArray(value.readings) ? value.readings : [],
      answers: value.answers ?? {},
      entered: value.entered ?? {},
    }
  } catch {
    return null
  }
}

/** Photos no answer covers yet, oldest first. */
export function getUnreadPhotos<T extends KeptPhoto>(session: {
  photos: T[]
  readings: PhotoReading[]
}): T[] {
  return session.photos.slice(session.readings.length)
}

export function createPhotoQueue({ storage, files, now = Date.now }: PhotoQueueDeps) {
  const key = (seatKey: string) => `${PREFIX}${seatKey}`

  async function removeFiles(photos: KeptPhoto[]) {
    await Promise.all(
      photos.map((photo) =>
        files.remove(photo.id).catch((error) => {
          console.warn('Could not delete a card photo.', error)
        })
      )
    )
  }

  async function readSession(seatKey: string) {
    try {
      return parseScanSession(await storage.getItem(key(seatKey)))
    } catch (error) {
      console.warn('Could not read the kept card photos.', error)
      return null
    }
  }

  return {
    /** Stores a photo. Never throws: a full device still gets to read it now. */
    async addPhoto(photo: { base64: string; width: number; height: number }): Promise<LoadedPhoto> {
      const id = `${now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
      const kept = { ...photo, id, takenAt: new Date(now()).toISOString() }
      try {
        return { ...kept, uri: await files.save(id, photo.base64), stored: true }
      } catch (error) {
        console.warn('Could not store a card photo on this device.', error)
        return { ...kept, uri: `data:image/jpeg;base64,${photo.base64}`, stored: false }
      }
    },

    /** Resolves false when the device refused to store it. */
    async save(seatKey: string, session: ScanSession): Promise<boolean> {
      const photos = session.photos.map(({ id, takenAt, width, height }) => ({
        id,
        takenAt,
        width,
        height,
      }))
      try {
        await storage.setItem(key(seatKey), JSON.stringify({ ...session, photos }))
        return true
      } catch (error) {
        console.warn('Could not store the card photos of this seat.', error)
        return false
      }
    },

    async load(
      seatKey: string
    ): Promise<{ session: ScanSession; photos: LoadedPhoto[] } | null> {
      const session = await readSession(seatKey)
      if (!session) return null

      const photos: LoadedPhoto[] = []
      for (const photo of session.photos) {
        const file = await files.load(photo.id).catch(() => null)
        if (file) {
          photos.push({ ...photo, ...file, stored: true })
        } else if (photos.length < session.readings.length) {
          // Already read: its numbers still count without the picture.
          photos.push({ ...photo, base64: '', uri: '', stored: false })
        }
      }
      return { session: { ...session, photos }, photos }
    },

    /** Whether this seat has photos that are not a saved score yet. */
    async hasPhotos(seatKey: string) {
      return ((await readSession(seatKey))?.photos.length ?? 0) > 0
    },

    removePhoto: (photo: KeptPhoto) => removeFiles([photo]),

    async clear(seatKey: string) {
      const session = await readSession(seatKey)
      try {
        await storage.removeItem(key(seatKey))
      } catch (error) {
        console.warn('Could not clear the kept card photos.', error)
        return
      }
      if (session) await removeFiles(session.photos)
    },

    /** Deletes photos of games that were never finished on this device. */
    async prune() {
      try {
        const keys = (await storage.getAllKeys()).filter((item) => item.startsWith(PREFIX))
        for (const item of keys) {
          const session = parseScanSession(await storage.getItem(item))
          const newest = Math.max(
            0,
            ...(session?.photos ?? []).map((photo) => Date.parse(photo.takenAt) || 0)
          )
          if (now() - newest < KEEP_PHOTOS_MS) continue
          await storage.removeItem(item)
          if (session) await removeFiles(session.photos)
        }
      } catch (error) {
        console.warn('Could not clean up old card photos.', error)
      }
    },
  }
}

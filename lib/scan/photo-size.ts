import { visionSize } from '../../supabase/functions/_shared/tableau/image.ts'

/**
 * Photo settings for the app. The model reads up to 2576 px on the long edge
 * and 4784 patches of 28 px; more pixels only cost upload time.
 */
export const PHOTO_LIMITS = {
  jpegQuality: 0.85,
  /** Photos in one request. Players can still add more afterwards. */
  maxPhotosPerRequest: 4,
  /** Decoded bytes of one photo; the server refuses more. */
  maxBytes: 4 * 1024 * 1024,
  mediaType: 'image/jpeg',
} as const

/** The size to scale a photo to before sending. Never scales up. */
export function targetPhotoSize(width: number, height: number) {
  return visionSize(width, height)
}

/**
 * Photo scoring ships only in builds made with EXPO_PUBLIC_PHOTO_SCORING=on.
 * It needs its server function and key, and its accuracy is still being
 * measured (docs/photo-scoring.md).
 */
export function isPhotoScoringOn() {
  return process.env.EXPO_PUBLIC_PHOTO_SCORING === 'on'
}

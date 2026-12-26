import { ImageManipulator, SaveFormat } from 'expo-image-manipulator'
import { PHOTO_LIMITS, targetPhotoSize } from './photo-size'

export type PreparedPhoto = { base64: string; width: number; height: number }

/** Turns a camera picture into the size and format the reader uses. */
export async function preparePhoto(uri: string): Promise<PreparedPhoto> {
  const context = ImageManipulator.manipulate(uri)
  // The rendered size: the camera may report the sides before rotation.
  const original = await context.renderAsync()
  const size = targetPhotoSize(original.width, original.height)
  const image =
    size.width === original.width ? original : await context.resize(size).renderAsync()
  const saved = await image.saveAsync({
    base64: true,
    compress: PHOTO_LIMITS.jpegQuality,
    format: SaveFormat.JPEG,
  })

  if (!saved.base64) throw new Error('This photo could not be opened.')
  return { base64: saved.base64, width: saved.width, height: saved.height }
}

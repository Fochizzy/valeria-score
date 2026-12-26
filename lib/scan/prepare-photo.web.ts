import { PHOTO_LIMITS, targetPhotoSize } from './photo-size'

function openImage(uri: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = document.createElement('img')
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('This photo could not be opened.'))
    image.src = uri
  })
}

/**
 * Turns a camera picture into the size and format the reader uses. Draws
 * straight to the final size: iPhones refuse a canvas over 16.7 megapixels
 * and give back an empty picture, and their photos are 24.
 */
export async function preparePhoto(uri: string) {
  const image = await openImage(uri)
  const size = targetPhotoSize(image.naturalWidth, image.naturalHeight)
  const canvas = document.createElement('canvas')
  canvas.width = size.width
  canvas.height = size.height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('This photo could not be opened.')
  context.imageSmoothingQuality = 'high'
  context.drawImage(image, 0, 0, size.width, size.height)

  const dataUrl = canvas.toDataURL(PHOTO_LIMITS.mediaType, PHOTO_LIMITS.jpegQuality)
  return { base64: dataUrl.slice(dataUrl.indexOf(',') + 1), ...size }
}

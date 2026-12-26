// Image facts needed to talk about pixels with the model. Pure.

export type ImageMediaType = 'image/jpeg' | 'image/png' | 'image/webp'

const PATCH = 28
const MAX_EDGE = 2576
const MAX_PATCHES = 4784

function fits(width: number, height: number) {
  const across = Math.ceil(width / PATCH)
  const down = Math.ceil(height / PATCH)
  return across * PATCH <= MAX_EDGE && down * PATCH <= MAX_EDGE && across * down <= MAX_PATCHES
}

function roundHalfEven(value: number) {
  const floor = Math.floor(value)
  if (value - floor !== 0.5) return Math.round(value)
  return floor % 2 === 0 ? floor : floor + 1
}

/**
 * The size the model sees a photo at: the largest one with the same shape
 * inside its limits. Coordinates it reports are pixels of this size.
 */
export function visionSize(width: number, height: number): { width: number; height: number } {
  if (fits(width, height)) return { width, height }
  if (height > width) {
    const turned = visionSize(height, width)
    return { width: turned.height, height: turned.width }
  }

  const aspect = width / height
  const heightFor = (w: number) => Math.max(roundHalfEven(w / aspect), 1)
  let low = 1
  let high = width
  while (low + 1 < high) {
    const middle = Math.floor((low + high) / 2)
    if (fits(middle, heightFor(middle))) low = middle
    else high = middle
  }
  return { width: low, height: heightFor(low) }
}

const ascii = (bytes: Uint8Array, start: number, text: string) =>
  [...text].every((char, index) => bytes[start + index] === char.charCodeAt(0))

const u16be = (b: Uint8Array, i: number) => (b[i] << 8) | b[i + 1]
const u16le = (b: Uint8Array, i: number) => b[i] | (b[i + 1] << 8)
const u24le = (b: Uint8Array, i: number) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16)

export type ImageInfo = { mediaType: ImageMediaType; width: number; height: number }

/**
 * Type and size from the bytes themselves; null when it is not a usable image.
 * EXIF rotation is ignored, as the model ignores it: turn the pixels upright
 * before sending.
 */
export function readImageInfo(bytes: Uint8Array): ImageInfo | null {
  const info = readJpeg(bytes) ?? readPng(bytes) ?? readWebp(bytes)
  if (!info || info.width < 1 || info.height < 1) return null
  return info
}

function readPng(b: Uint8Array): ImageInfo | null {
  if (b.length < 24 || b[0] !== 0x89 || !ascii(b, 1, 'PNG') || !ascii(b, 12, 'IHDR')) return null
  const u32 = (i: number) => u16be(b, i) * 65536 + u16be(b, i + 2)
  return { mediaType: 'image/png', width: u32(16), height: u32(20) }
}

function readWebp(b: Uint8Array): ImageInfo | null {
  if (b.length < 30 || !ascii(b, 0, 'RIFF') || !ascii(b, 8, 'WEBP')) return null
  const mediaType = 'image/webp'
  if (ascii(b, 12, 'VP8X')) {
    return { mediaType, width: u24le(b, 24) + 1, height: u24le(b, 27) + 1 }
  }
  if (ascii(b, 12, 'VP8L')) {
    const bits = u16le(b, 21) + u16le(b, 23) * 65536
    return { mediaType, width: (bits & 0x3fff) + 1, height: (Math.floor(bits / 16384) & 0x3fff) + 1 }
  }
  if (ascii(b, 12, 'VP8 ')) {
    return { mediaType, width: u16le(b, 26) & 0x3fff, height: u16le(b, 28) & 0x3fff }
  }
  return null
}

function readJpeg(b: Uint8Array): ImageInfo | null {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null

  let i = 2
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null
    const marker = b[i + 1]
    if (marker === 0xff) {
      i += 1
      continue
    }
    const length = u16be(b, i + 2)
    if (length < 2) return null
    const isFrame =
      marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc
    if (isFrame) {
      return { mediaType: 'image/jpeg', width: u16be(b, i + 7), height: u16be(b, i + 5) }
    }
    i += 2 + length
  }
  return null
}

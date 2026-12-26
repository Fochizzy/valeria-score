export const JOIN_LINK_SCHEME = 'valeriascore'

/**
 * Origin of the hosted web app, from EXPO_PUBLIC_WEB_ORIGIN. Accepts a bare
 * host or a full URL and returns "https://host[:port]", or '' when unset or
 * unusable. http is only accepted for local testing.
 */
export function normalizeWebOrigin(raw: string | null | undefined): string {
  const value = String(raw ?? '').trim()
  if (!value) return ''

  const match = /^(?:(https?):\/\/)?([A-Za-z0-9.-]+)(:\d{1,5})?(?:\/.*)?$/i.exec(value)
  if (!match) return ''

  const host = match[2].toLowerCase()
  const scheme = (match[1] ?? 'https').toLowerCase()
  const isLocal = host === 'localhost' || /^\d+(\.\d+){3}$/.test(host)

  if (scheme === 'http' && !isLocal) return ''

  return `${scheme}://${host}${match[3] ?? ''}`
}

/** The configured web origin, or '' until the web app is hosted. */
export function getWebOrigin(): string {
  return normalizeWebOrigin(process.env.EXPO_PUBLIC_WEB_ORIGIN)
}

export function normalizeJoinCode(raw: string | null | undefined): string {
  if (!raw) return ''

  return raw.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6)
}

export function isCompleteJoinCode(code: string | null | undefined): boolean {
  return normalizeJoinCode(code).length === 6
}

/**
 * Link encoded into the table QR code. With a web origin it is an https link
 * that any phone camera opens in the browser (or in the app, when installed).
 * Without one it is the app-scheme link, which needs the app.
 */
export function buildJoinUrl(joinCode: string, webOrigin: string = getWebOrigin()): string {
  const normalized = normalizeJoinCode(joinCode)

  if (normalized.length !== 6) {
    return ''
  }

  const origin = normalizeWebOrigin(webOrigin)

  return origin
    ? `${origin}/join/${normalized}`
    : `${JOIN_LINK_SCHEME}://join/${normalized}`
}

/**
 * Pull a join code out of a scanned, tapped or pasted link. Accepts our own
 * https links, the app scheme form (valeriascore://join/ABC123) and bare
 * router paths (/join/ABC123). Links to any other site are not ours.
 */
export function extractJoinCodeFromUrl(
  url: string | null | undefined,
  webOrigin: string = getWebOrigin()
): string | null {
  const value = String(url ?? '').trim()
  if (!value) return null

  let path = value
  const absolute = /^([a-z][a-z0-9+.-]*):\/\/([^/?#]*)(.*)$/i.exec(value)

  if (absolute) {
    const scheme = absolute[1].toLowerCase()

    if (scheme === JOIN_LINK_SCHEME) {
      path = `/${absolute[2]}${absolute[3]}`
    } else {
      const origin = normalizeWebOrigin(webOrigin)

      if (!origin || `${scheme}://${absolute[2].toLowerCase()}` !== origin) {
        return null
      }

      path = absolute[3]
    }
  }

  const match = /^\/+join\/([A-Za-z0-9]{6})(?:[/?#]|$)/.exec(path)

  return match ? normalizeJoinCode(match[1]) : null
}

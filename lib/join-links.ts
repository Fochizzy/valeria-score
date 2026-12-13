export const JOIN_LINK_SCHEME = 'valeriascore'

/**
 * The companion website (wrangler.jsonc). Table QR codes shown in the phone
 * app point here, so any phone camera can open them: an iPhone lands on the
 * website's join page, and an Android phone with the app installed opens the
 * app instead (Android App Links: the intent filter in app.json plus
 * public/.well-known/assetlinks.json on the site).
 *
 * Printed QR codes keep this address for good. To move the site, add the new
 * host next to this one (app.json intent filter, assetlinks.json on both
 * hosts) rather than replacing it.
 */
export const COMPANION_SITE_ORIGIN = 'https://valeria-score.fochizzy.workers.dev'

export function normalizeJoinCode(raw: string | null | undefined): string {
  if (!raw) return ''

  return raw.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6)
}

export function isCompleteJoinCode(code: string | null | undefined): boolean {
  return normalizeJoinCode(code).length === 6
}

/**
 * Link encoded into the table QR code. Scanning it (or tapping it in a
 * message) opens straight into the join flow for this session.
 *
 * Pass a web origin (see joinQrOrigin) for a plain https address, which any
 * phone camera opens, so players without the app (iPhone) can join in the
 * browser. Without one this is the app-scheme deep link, which only opens
 * the Android app.
 */
export function buildJoinUrl(joinCode: string, webOrigin?: string | null): string {
  const normalized = normalizeJoinCode(joinCode)

  if (normalized.length !== 6) {
    return ''
  }

  if (webOrigin) {
    return `${webOrigin.replace(/\/+$/, '')}/join/${normalized}`
  }

  return `${JOIN_LINK_SCHEME}://join/${normalized}`
}

/**
 * Origin for the table QR code's join link. The website passes its own
 * address, so a preview deploy or `wrangler dev` links to itself. The phone
 * app has no page origin and uses the live companion site.
 */
export function joinQrOrigin(pageOrigin?: string | null): string {
  return pageOrigin || COMPANION_SITE_ORIGIN
}

/**
 * Pull a join code out of a scanned/tapped URL. Accepts the website form
 * (https://<site>/join/ABC123), the app scheme form used by older QR codes
 * (valeriascore://join/ABC123) and bare router paths (/join/ABC123).
 */
export function extractJoinCodeFromUrl(url: string | null | undefined): string | null {
  if (!url) return null

  const match = /(?:^|\/)join\/([A-Za-z0-9]{6})(?:[/?#]|$)/.exec(url)

  if (!match) {
    return null
  }

  return normalizeJoinCode(match[1])
}

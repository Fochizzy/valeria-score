// A guest's host makes a claim code (issue_guest_claim_code, migration
// 20261210120250) and gives it to the person who played as that guest. They
// enter it with the guest's Player ID when they create their account.

export type GuestClaimCode = {
  code: string
  expiresAt: string
}

export const ISSUE_GUEST_CLAIM_CODE_RPC = 'issue_guest_claim_code'

export function parseGuestClaimCode(data: unknown): GuestClaimCode | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return null
  }

  const row = data as Record<string, unknown>
  const code = typeof row.code === 'string' ? row.code.trim() : ''
  const expiresAt = typeof row.expires_at === 'string' ? row.expires_at : ''

  if (!code || !expiresAt) {
    return null
  }

  return { code, expiresAt }
}

/** Splits an 8-character code in half so it is easier to read aloud. */
export function formatClaimCodeForDisplay(code: string) {
  const clean = String(code ?? '').trim().toUpperCase()

  if (clean.length !== 8) {
    return clean
  }

  return `${clean.slice(0, 4)}-${clean.slice(4)}`
}

function defaultFormatDate(isoDate: string) {
  const parsed = new Date(isoDate)
  return Number.isNaN(parsed.getTime()) ? isoDate : parsed.toLocaleDateString()
}

export function buildGuestClaimCodeCopy(
  input: GuestClaimCode & { guestLabel: string },
  formatDate: (isoDate: string) => string = defaultFormatDate
) {
  const guestLabel = input.guestLabel.trim() || 'this guest'

  return {
    title: 'Claim code',
    body:
      `${formatClaimCodeForDisplay(input.code)}\n\n` +
      `Give this code to ${guestLabel}. When they create an account, they tap ` +
      `"I previously played as a guest" and enter the guest's Player ID and this code. ` +
      `Their games then move to their account and this guest profile is removed.\n\n` +
      `It works once and expires on ${formatDate(input.expiresAt)}. ` +
      `Making a new code replaces this one.`,
  }
}

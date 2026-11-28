export type ManageDataGuestProfileRow = {
  id: string
  display_name: string
  public_player_id: string
}

export type ManageDataSessionRow = {
  id: string
  join_code: string | null
  created_at?: string | null
}

export function buildManageDataSummary(input: {
  guestProfiles: ManageDataGuestProfileRow[]
  ownedSessions: ManageDataSessionRow[]
}) {
  return {
    guestCount: input.guestProfiles.length,
    sessionCount: input.ownedSessions.length,
  }
}

export function buildManagedGuestDeleteLabel(guest: ManageDataGuestProfileRow) {
  return `${guest.display_name} (${guest.public_player_id})`
}

export function buildManagedSessionTitle(session: ManageDataSessionRow) {
  return session.join_code ? `Code ${session.join_code}` : 'Owned Session'
}

export function buildManagedSessionSubtitle(session: ManageDataSessionRow) {
  return session.id
}

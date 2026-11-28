type GuestPlayerProfile = {
  id: string
  display_name: string
  public_player_id: string
}

type GuestPlayerRouteParamsInput = {
  joinCode?: string
  sessionId?: string
}

type GuestPlayerCreateInput = {
  displayName: string
  playerId: string
}

export function normalizeGuestPlayerRouteParams({
  joinCode,
  sessionId,
}: GuestPlayerRouteParamsInput) {
  return {
    sessionId: typeof sessionId === 'string' ? sessionId : '',
    joinCode: typeof joinCode === 'string' ? joinCode : '',
  }
}

export function validateGuestPlayerSearch(playerId: string) {
  const normalized = normalizeGuestPlayerId(playerId)

  if (!normalized) {
    return {
      playerId: '',
      error: {
        title: 'Missing Player ID',
        message: 'Enter a Player ID first.',
      },
    }
  }

  return {
    playerId: normalized,
    error: null,
  }
}

export function prepareGuestPlayerCreateInput({
  displayName,
  playerId,
}: GuestPlayerCreateInput) {
  const trimmedName = displayName.trim()
  const normalizedPlayerId = normalizeGuestPlayerId(playerId)

  if (!trimmedName) {
    return {
      value: null,
      error: {
        title: 'Missing name',
        message: 'Enter a player name first.',
      },
    }
  }

  if (!normalizedPlayerId) {
    return {
      value: null,
      error: {
        title: 'Missing Player ID',
        message: 'Enter a Player ID for the guest player.',
      },
    }
  }

  if (normalizedPlayerId.length < 3) {
    return {
      value: null,
      error: {
        title: 'Player ID too short',
        message: 'Use at least 3 characters.',
      },
    }
  }

  return {
    value: {
      displayName: trimmedName,
      publicPlayerId: normalizedPlayerId,
    },
    error: null,
  }
}

export function buildGuestPlayerProfileMeta(
  profile: Pick<GuestPlayerProfile, 'public_player_id'>
) {
  return `Player ID: ${profile.public_player_id}`
}

export function buildGuestPlayerScoreRoute(
  profile: Pick<GuestPlayerProfile, 'display_name' | 'id'>,
  routeParams: { joinCode: string; sessionId: string }
) {
  return {
    pathname: '/score' as const,
    params: {
      sessionId: routeParams.sessionId,
      joinCode: routeParams.joinCode,
      guestMode: '1',
      guestName: profile.display_name,
      guestProfileId: profile.id,
    },
  }
}

function normalizeGuestPlayerId(value: string) {
  return value
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 20)
}

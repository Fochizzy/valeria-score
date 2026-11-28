type CreateUserValidationInput = {
  email: string
  password: string
}

type CreateUserRouteInput = {
  hasSession: boolean
  publicPlayerId: string | null | undefined
}

export function getCreateUserValidationError({
  email,
  password,
}: CreateUserValidationInput) {
  if (!email || !password) {
    return {
      title: 'Missing info',
      message: 'Enter an email and password.',
    }
  }

  if (password.length < 6) {
    return {
      title: 'Password too short',
      message: 'Use at least 6 characters.',
    }
  }

  return null
}

export function resolveCreateUserRoute({
  hasSession,
  publicPlayerId,
}: CreateUserRouteInput) {
  if (!hasSession) return '/login'
  return publicPlayerId ? '/create-session' : '/choose-player-id'
}

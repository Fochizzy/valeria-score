export const REMEMBER_ME_KEY = 'remember_me_enabled'
export const REMEMBERED_EMAIL_KEY = 'remembered_email'
export const REMEMBERED_PASSWORD_KEY = 'remembered_password'

type HydratedRememberedLoginStateInput = {
  enabledValue: string | null
  savedEmail: string | null
  savedPassword: string | null
}

type RememberedLoginPersistenceInput = {
  email: string
  password: string
  rememberMe: boolean
}

export function buildHydratedRememberedLoginState({
  enabledValue,
  savedEmail,
  savedPassword,
}: HydratedRememberedLoginStateInput) {
  const rememberMe = enabledValue === 'true'

  return {
    rememberMe,
    email: rememberMe ? savedEmail ?? '' : '',
    password: rememberMe ? savedPassword ?? '' : '',
  }
}

export function buildRememberedLoginPersistence({
  email,
  password,
  rememberMe,
}: RememberedLoginPersistenceInput) {
  return {
    rememberMe,
    enabledValue: rememberMe ? 'true' : 'false',
    email,
    password,
    shouldClearCredentials: !rememberMe,
  }
}

export function resolvePostLoginPath(publicPlayerId: string | null | undefined) {
  return publicPlayerId ? '/create-session' : '/choose-player-id'
}

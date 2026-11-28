import AsyncStorage from '@react-native-async-storage/async-storage'

import {
  buildHydratedRememberedLoginState,
  buildRememberedLoginPersistence,
  REMEMBERED_EMAIL_KEY,
  REMEMBERED_PASSWORD_KEY,
  REMEMBER_ME_KEY,
} from './login-screen-state'

export async function loadRememberedLoginState() {
  const [enabledValue, savedEmail, savedPassword] = await Promise.all([
    AsyncStorage.getItem(REMEMBER_ME_KEY),
    AsyncStorage.getItem(REMEMBERED_EMAIL_KEY),
    AsyncStorage.getItem(REMEMBERED_PASSWORD_KEY),
  ])

  return buildHydratedRememberedLoginState({
    enabledValue,
    savedEmail,
    savedPassword,
  })
}

export async function persistRememberedLoginState(
  rememberMe: boolean,
  email: string,
  password: string
) {
  const persistence = buildRememberedLoginPersistence({
    rememberMe,
    email,
    password,
  })

  if (!persistence.shouldClearCredentials) {
    await Promise.all([
      AsyncStorage.setItem(REMEMBER_ME_KEY, persistence.enabledValue),
      AsyncStorage.setItem(REMEMBERED_EMAIL_KEY, persistence.email),
      AsyncStorage.setItem(REMEMBERED_PASSWORD_KEY, persistence.password),
    ])
    return
  }

  await Promise.all([
    AsyncStorage.setItem(REMEMBER_ME_KEY, persistence.enabledValue),
    AsyncStorage.removeItem(REMEMBERED_EMAIL_KEY),
    AsyncStorage.removeItem(REMEMBERED_PASSWORD_KEY),
  ])
}

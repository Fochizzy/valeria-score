import AsyncStorage from '@react-native-async-storage/async-storage'

// Once per device. Raise the version when the text below changes in meaning,
// so that everyone is asked again.
const STORAGE_KEY = 'photo-permission/v1'

export const PHOTO_PERMISSION_TEXT =
  'Your photo goes to our server and to Anthropic, an AI company, to read the cards. We do not store it. Anthropic may keep it for up to 30 days.'

/** False when it was never given, or when this device cannot tell. */
export async function hasPhotoPermission() {
  try {
    return (await AsyncStorage.getItem(STORAGE_KEY)) !== null
  } catch {
    return false
  }
}

export async function rememberPhotoPermission() {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, new Date().toISOString())
  } catch (error) {
    // The answer still holds for this screen; next time it is asked again.
    console.warn('Could not remember the photo permission.', error)
  }
}

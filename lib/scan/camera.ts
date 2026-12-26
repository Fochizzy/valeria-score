import * as ImagePicker from 'expo-image-picker'
import { Platform } from 'react-native'

export type PickedPhotos =
  | { type: 'picked'; uris: string[] }
  | { type: 'canceled' }
  | { type: 'failed'; message: string }

const OPTIONS: ImagePicker.ImagePickerOptions = {
  mediaTypes: ['images'],
  quality: 1,
  exif: false,
}

/**
 * Opens the camera, or the photo library. In a browser the first call here
 * must happen inside the tap: phones refuse to open the camera after a wait.
 */
export async function pickPhotos(source: 'camera' | 'library'): Promise<PickedPhotos> {
  try {
    if (source === 'camera' && Platform.OS !== 'web') {
      const permission = await ImagePicker.requestCameraPermissionsAsync()
      if (!permission.granted) {
        return {
          type: 'failed',
          message:
            'The camera is turned off for this app. Turn it on in Settings, or choose a photo.',
        }
      }
    }

    const result =
      source === 'camera'
        ? await ImagePicker.launchCameraAsync({
            ...OPTIONS,
            cameraType: ImagePicker.CameraType.back,
          })
        : await ImagePicker.launchImageLibraryAsync({
            ...OPTIONS,
            allowsMultipleSelection: true,
            selectionLimit: 4,
          })

    return result.canceled || !result.assets?.length
      ? { type: 'canceled' }
      : { type: 'picked', uris: result.assets.map((asset) => asset.uri) }
  } catch (error) {
    console.warn('Could not open the camera.', error)
    return {
      type: 'failed',
      message: 'The camera did not open. Choose a photo instead, or type your score in.',
    }
  }
}

// Photos taken on another screen, on their way to /scan. A route param cannot
// carry a picture.
let handedOver: { draftStorageKey: string; uris: string[] } | null = null

export function handOverPhotos(draftStorageKey: string, uris: string[]) {
  handedOver = { draftStorageKey, uris }
}

export function takeHandedOverPhotos(draftStorageKey: string): string[] {
  const uris = handedOver?.draftStorageKey === draftStorageKey ? handedOver.uris : []
  handedOver = null
  return uris
}

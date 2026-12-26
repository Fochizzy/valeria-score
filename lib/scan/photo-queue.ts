import AsyncStorage from '@react-native-async-storage/async-storage'
import { deletePhotoFile, loadPhotoFile, savePhotoFile } from './photo-files'
import { createPhotoQueue } from './queue'

/** The photo queue on this device. */
export const photoQueue = createPhotoQueue({
  storage: AsyncStorage,
  files: { save: savePhotoFile, load: loadPhotoFile, remove: deletePhotoFile },
})

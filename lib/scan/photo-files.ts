import { Directory, File, Paths } from 'expo-file-system'

// Photos waiting to be read, on iOS and Android. In the document folder: the
// system may empty the cache folder at any time.
function photoFile(id: string) {
  const folder = new Directory(Paths.document, 'scan-photos')
  if (!folder.exists) folder.create({ intermediates: true })
  return new File(folder, `${id}.jpg`)
}

/** Stores a photo and returns an address an Image can show. */
export async function savePhotoFile(id: string, base64: string): Promise<string> {
  const file = photoFile(id)
  if (!file.exists) file.create()
  file.write(Uint8Array.from(atob(base64), (char) => char.charCodeAt(0)))
  return file.uri
}

export async function loadPhotoFile(
  id: string
): Promise<{ base64: string; uri: string } | null> {
  const file = photoFile(id)
  return file.exists ? { base64: await file.base64(), uri: file.uri } : null
}

export async function deletePhotoFile(id: string): Promise<void> {
  const file = photoFile(id)
  if (file.exists) file.delete()
}

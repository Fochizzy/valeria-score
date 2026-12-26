// Photos waiting to be read, in a browser. IndexedDB, because localStorage is
// too small for photos.
const STORE = 'photos'

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('valeria-scan', 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error('Photo storage is busy.'))
  })
}

async function run<T>(
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  const database = await openDatabase()
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(STORE, mode)
      const request = work(transaction.objectStore(STORE))
      transaction.oncomplete = () => resolve(request.result)
      transaction.onerror = () => reject(transaction.error)
      transaction.onabort = () => reject(transaction.error)
    })
  } finally {
    database.close()
  }
}

const toUri = (base64: string) => `data:image/jpeg;base64,${base64}`

/** Stores a photo and returns an address an Image can show. */
export async function savePhotoFile(id: string, base64: string): Promise<string> {
  await run('readwrite', (store) => store.put(base64, id))
  return toUri(base64)
}

export async function loadPhotoFile(
  id: string
): Promise<{ base64: string; uri: string } | null> {
  const base64 = await run<unknown>('readonly', (store) => store.get(id))
  return typeof base64 === 'string' ? { base64, uri: toUri(base64) } : null
}

export async function deletePhotoFile(id: string): Promise<void> {
  await run('readwrite', (store) => store.delete(id))
}

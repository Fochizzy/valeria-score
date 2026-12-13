type DownloadDocument = Pick<Document, 'createElement' | 'body'>

type DownloadUrlApi = {
  createObjectURL: (blob: Blob) => string
  revokeObjectURL: (url: string) => void
}

type DownloadEnvironment = {
  document: DownloadDocument
  url: DownloadUrlApi
  schedule: (callback: () => void, delayMs: number) => unknown
}

// Safari starts a download after the click returns and fails if the object
// URL is already revoked, so keep it alive well past the click.
const REVOKE_DELAY_MS = 60_000

function defaultEnvironment(): DownloadEnvironment {
  return {
    document,
    url: URL,
    schedule: (callback, delayMs) => setTimeout(callback, delayMs),
  }
}

/**
 * Save text as a file from the browser. The website has no file system or
 * share sheet (expo-file-system and expo-sharing are native-only), so build a
 * Blob and click a temporary download link. iPhone Safari asks where to save
 * it, then puts it in Files.
 */
export function downloadTextFileInBrowser(
  fileName: string,
  contents: string,
  mimeType: string,
  environment: DownloadEnvironment = defaultEnvironment()
): void {
  const blob = new Blob([contents], { type: `${mimeType};charset=utf-8` })
  const objectUrl = environment.url.createObjectURL(blob)
  const link = environment.document.createElement('a')

  link.href = objectUrl
  link.download = fileName
  link.rel = 'noopener'
  link.style.display = 'none'

  environment.document.body.appendChild(link)
  link.click()
  link.remove()

  environment.schedule(() => environment.url.revokeObjectURL(objectUrl), REVOKE_DELAY_MS)
}

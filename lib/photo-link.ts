// Bounded download of a certificate photo from a Google Drive share link.
// Only Drive hosts are ever requested, including on redirects.
const ALLOWED_HOSTS = new Set(['drive.google.com', 'drive.usercontent.google.com'])
const MAX_BYTES = 8 * 1024 * 1024
const MAX_REDIRECTS = 4
const TIMEOUT_MS = 20_000

export class PhotoLinkError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'PhotoLinkError'
  }
}

export function driveDownloadUrl(link: string): string {
  const url = allowedUrl(link.trim())
  const id = url.searchParams.get('id') ?? url.pathname.match(/\/file\/d\/([^/]+)/)?.[1] ?? ''
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) throw new PhotoLinkError('Link is not a Google Drive file link')
  return `https://drive.google.com/uc?export=download&id=${id}`
}

export async function downloadDrivePhoto(link: string): Promise<Buffer> {
  const signal = AbortSignal.timeout(TIMEOUT_MS)
  let url = driveDownloadUrl(link)

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const response = await fetch(url, { redirect: 'manual', signal })
    const location = response.headers.get('location')
    if (response.status >= 300 && response.status < 400 && location) {
      await response.body?.cancel().catch(() => undefined)
      url = allowedUrl(new URL(location, url).toString()).toString()
      continue
    }
    if (!response.ok || response.headers.get('content-type')?.startsWith('text/html')) {
      await response.body?.cancel().catch(() => undefined)
      throw new PhotoLinkError('Link did not return an image. Check that the file is shared with anyone who has the link')
    }
    return readBounded(response)
  }
  throw new PhotoLinkError('Link redirected too many times')
}

function allowedUrl(value: string): URL {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new PhotoLinkError('Link is not a Google Drive file link')
  }
  if (url.protocol !== 'https:' || !ALLOWED_HOSTS.has(url.hostname)) {
    throw new PhotoLinkError('Only Google Drive links are supported')
  }
  return url
}

async function readBounded(response: Response): Promise<Buffer> {
  const chunks: Uint8Array[] = []
  let total = 0
  const reader = response.body?.getReader()
  if (!reader) throw new PhotoLinkError('Link returned an empty file')
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.length
    if (total > MAX_BYTES) {
      await reader.cancel().catch(() => undefined)
      throw new PhotoLinkError('Image file is too large')
    }
    chunks.push(value)
  }
  return Buffer.concat(chunks)
}

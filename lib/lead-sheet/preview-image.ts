import { normalizeImageLinkUrl } from "@/lib/lead-sheet/image-link"

const MAX_REDIRECTS = 3
const MAX_HTML_BYTES = 100_000
const FETCH_TIMEOUT_MS = 8_000

const TRACKING_HOSTS = [
  "facebook.com",
  "facebook.net",
  "google-analytics.com",
  "googletagmanager.com",
  "doubleclick.net",
]

/** Hosts the preview resolver must not fetch (internal networks and metadata endpoints). */
export function isBlockedPreviewHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.+$/, "")
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) return true
  if (host === "0.0.0.0" || host === "::1") return true
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host)
  if (ipv4) {
    const a = Number(ipv4[1])
    const b = Number(ipv4[2])
    if ([a, b, Number(ipv4[3]), Number(ipv4[4])].some((n) => n > 255)) return true
    if (a === 10 || a === 127 || a === 0) return true
    if (a === 169 && b === 254) return true
    if (a === 172 && b >= 16 && b <= 31) return true
    if (a === 192 && b === 168) return true
    if (a === 100 && b >= 64 && b <= 127) return true
  }
  if (!host.includes(".")) return true
  return false
}

function publicUrl(raw: string): string | null {
  const normalized = normalizeImageLinkUrl(raw)
  if (!normalized) return null
  try {
    const url = new URL(normalized)
    if (url.username || url.password) return null
    if (isBlockedPreviewHost(url.hostname)) return null
    return url.toString()
  } catch {
    return null
  }
}

function isTrackingHost(hostname: string): boolean {
  const host = hostname.toLowerCase()
  return TRACKING_HOSTS.some((blocked) => host === blocked || host.endsWith(`.${blocked}`))
}

function looksLikeImagePath(pathname: string): boolean {
  return /\.(avif|bmp|gif|jpe?g|png|svg|webp)$/i.test(pathname)
}

/** The picture address inside an HTML page, skipping tracking pixels. */
export function pickEmbeddedImageUrl(html: string): string | null {
  const found: string[] = []
  const pattern = /<img\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi
  for (const match of html.matchAll(pattern)) {
    const src = match[1]?.trim()
    if (src) found.push(src)
  }
  const og = /property=["']og:image["']\s+content=["']([^"']+)["']/i.exec(html)
  if (og?.[1]) found.push(og[1].trim())

  const usable = found.flatMap((src) => {
    const url = publicUrl(src)
    if (!url) return []
    try {
      if (isTrackingHost(new URL(url).hostname)) return []
    } catch {
      return []
    }
    return [url]
  })
  return usable.find((url) => looksLikeImagePath(new URL(url).pathname)) ?? usable[0] ?? null
}

async function readTextLimited(response: Response, maxBytes: number): Promise<string> {
  const reader = response.body?.getReader()
  if (!reader) return ""
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    while (size < maxBytes) {
      const { done, value } = await reader.read()
      if (done || !value) break
      size += value.byteLength
      chunks.push(value)
    }
  } finally {
    await reader.cancel()
  }
  const combined = new Uint8Array(Math.min(size, maxBytes))
  let offset = 0
  for (const chunk of chunks) {
    const take = Math.min(chunk.byteLength, combined.byteLength - offset)
    if (take <= 0) break
    combined.set(chunk.subarray(0, take), offset)
    offset += take
  }
  return new TextDecoder().decode(combined)
}

async function fetchPublic(url: string): Promise<Response | null> {
  let current = publicUrl(url)
  if (!current) return null
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const response = await fetch(current, {
      redirect: "manual",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: {
        Accept: "image/avif,image/webp,image/*,text/html;q=0.8",
        "User-Agent": "CensioCrmImagePreview",
      },
    })
    if (response.status >= 300 && response.status < 400) {
      const next = response.headers.get("location")
      await response.body?.cancel()
      if (!next) return null
      current = publicUrl(new URL(next, current).toString())
      if (!current) return null
      continue
    }
    return response
  }
  return null
}

/**
 * A URL an <img> can draw. Direct images pass through. An HTML page (the Lykke photo links)
 * yields the picture embedded in that page.
 */
export async function resolvePreviewImageSource(raw: string): Promise<string | null> {
  const response = await fetchPublic(raw)
  if (!response?.ok) return null
  const contentType = response.headers.get("content-type")?.toLowerCase() ?? ""
  if (contentType.startsWith("image/")) {
    await response.body?.cancel()
    return publicUrl(response.url) ?? publicUrl(raw)
  }
  if (!contentType.includes("html") && !contentType.includes("text")) {
    await response.body?.cancel()
    return null
  }
  const html = await readTextLimited(response, MAX_HTML_BYTES)
  const embedded = pickEmbeddedImageUrl(html)
  if (!embedded) return null
  // The browser loads the picture. Checking it here would download the file twice.
  if (looksLikeImagePath(new URL(embedded).pathname)) return embedded
  const check = await fetchPublic(embedded)
  if (!check?.ok) return null
  const embeddedType = check.headers.get("content-type")?.toLowerCase() ?? ""
  await check.body?.cancel()
  return embeddedType.startsWith("image/") ? embedded : null
}

import { describe, expect, it } from "vitest"

import { isBlockedPreviewHost, pickEmbeddedImageUrl } from "@/lib/lead-sheet/preview-image"

describe("pickEmbeddedImageUrl", () => {
  it("uses the picture in the page and skips the tracking pixel", () => {
    const html = `
      <img src="https://www.facebook.com/tr?id=1" />
      <img src="https://example.public.blob.vercel-storage.com/lykketattoo-funnel/e6d59d609d.jpg" />
    `
    expect(pickEmbeddedImageUrl(html)).toBe(
      "https://example.public.blob.vercel-storage.com/lykketattoo-funnel/e6d59d609d.jpg"
    )
  })

  it("ignores pages with no usable picture", () => {
    expect(pickEmbeddedImageUrl("<p>No image</p>")).toBeNull()
    expect(pickEmbeddedImageUrl('<img src="https://www.facebook.com/tr?id=1" />')).toBeNull()
  })
})

describe("isBlockedPreviewHost", () => {
  it("blocks internal hosts", () => {
    expect(isBlockedPreviewHost("localhost")).toBe(true)
    expect(isBlockedPreviewHost("127.0.0.1")).toBe(true)
    expect(isBlockedPreviewHost("169.254.169.254")).toBe(true)
    expect(isBlockedPreviewHost("10.0.0.5")).toBe(true)
    expect(isBlockedPreviewHost("192.168.1.4")).toBe(true)
    expect(isBlockedPreviewHost("redis")).toBe(true)
  })

  it("allows public hosts", () => {
    expect(isBlockedPreviewHost("lykketattoo.censio.dk")).toBe(false)
    expect(isBlockedPreviewHost("example.public.blob.vercel-storage.com")).toBe(false)
  })
})

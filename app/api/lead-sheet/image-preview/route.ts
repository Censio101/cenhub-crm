import { NextResponse } from "next/server"

import {
  organizationErrorResponse,
  requireOrganizationContext,
} from "@/lib/auth/require-organization-context"
import { resolvePreviewImageSource } from "@/lib/lead-sheet/preview-image"

/** Turns a stored image link into a URL an <img> can draw, when the link itself is a page. */
export async function GET(request: Request) {
  try {
    await requireOrganizationContext()
    const raw = new URL(request.url).searchParams.get("url") ?? ""
    const src = await resolvePreviewImageSource(raw)
    return NextResponse.json({ src })
  } catch (error) {
    const orgResponse = organizationErrorResponse(error)
    if (orgResponse.status !== 500) return orgResponse
    return NextResponse.json({ src: null })
  }
}

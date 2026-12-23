import { NextResponse } from "next/server"

import { adminErrorResponse, requireCensioAdmin } from "@/lib/auth/require-censio-admin"
import { getOrganizationBySlug } from "@/lib/db/organizations-repository"
import { parseFollowUpSettingsInput } from "@/lib/follow-up/settings"
import { loadFollowUpSettings, saveFollowUpSettings } from "@/lib/follow-up/settings-store"
import { createAdminClient } from "@/lib/supabase/admin"

type RouteContext = { params: Promise<{ slug: string }> }

/** One client's lead follow-up settings (Censio admin only). */
export async function GET(_request: Request, context: RouteContext) {
  try {
    await requireCensioAdmin()
    const { slug } = await context.params
    const admin = createAdminClient()
    const organization = await getOrganizationBySlug(admin, slug)
    if (!organization) {
      return NextResponse.json({ error: "Organization not found" }, { status: 404 })
    }
    return NextResponse.json({ settings: await loadFollowUpSettings(admin, organization.id) })
  } catch (error) {
    return adminErrorResponse(error)
  }
}

export async function PUT(request: Request, context: RouteContext) {
  try {
    await requireCensioAdmin()
    const { slug } = await context.params
    const parsed = parseFollowUpSettingsInput(await request.json().catch(() => null))
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 })

    const admin = createAdminClient()
    const organization = await getOrganizationBySlug(admin, slug)
    if (!organization) {
      return NextResponse.json({ error: "Organization not found" }, { status: 404 })
    }
    return NextResponse.json({
      settings: await saveFollowUpSettings(admin, organization.id, parsed.value),
    })
  } catch (error) {
    return adminErrorResponse(error)
  }
}

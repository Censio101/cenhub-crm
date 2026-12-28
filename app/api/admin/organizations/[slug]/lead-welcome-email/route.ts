import { NextResponse } from "next/server"

import { adminErrorResponse, requireCensioAdmin } from "@/lib/auth/require-censio-admin"
import { listLeadFunnelsForOrganization } from "@/lib/db/lead-funnels-repository"
import { getOrganizationBySlug } from "@/lib/db/organizations-repository"
import { resolveOrganizationServices } from "@/lib/db/services-repository"
import { welcomeLogo } from "@/lib/email/lead-welcome-email"
import {
  loadLeadWelcomeSettings,
  parseLeadWelcomeInput,
  saveLeadWelcomeSettings,
} from "@/lib/leads/lead-welcome-settings"
import { createAdminClient } from "@/lib/supabase/admin"

type RouteContext = { params: Promise<{ slug: string }> }

export async function GET(_request: Request, context: RouteContext) {
  try {
    await requireCensioAdmin()
    const { slug } = await context.params
    const admin = createAdminClient()
    const organization = await getOrganizationBySlug(admin, slug)
    if (!organization) {
      return NextResponse.json({ error: "Organization not found" }, { status: 404 })
    }

    const [settings, funnels, services] = await Promise.all([
      loadLeadWelcomeSettings(admin, organization),
      listLeadFunnelsForOrganization(admin, organization.id),
      resolveOrganizationServices(admin, organization.id),
    ])
    const ids = new Set(funnels.map((funnel) => funnel.id))
    return NextResponse.json({
      settings: { ...settings, funnelIds: settings.funnelIds.filter((id) => ids.has(id)) },
      funnels: funnels.map((funnel) => ({ id: funnel.id, name: funnel.name })),
      preview: {
        companyName: organization.name,
        service: services[0]?.nameDa ?? "",
        logo: welcomeLogo(organization),
      },
    })
  } catch (error) {
    return adminErrorResponse(error)
  }
}

export async function PUT(request: Request, context: RouteContext) {
  try {
    await requireCensioAdmin()
    const { slug } = await context.params
    const admin = createAdminClient()
    const organization = await getOrganizationBySlug(admin, slug)
    if (!organization) {
      return NextResponse.json({ error: "Organization not found" }, { status: 404 })
    }

    const funnels = await listLeadFunnelsForOrganization(admin, organization.id)
    const parsed = parseLeadWelcomeInput(
      await request.json().catch(() => null),
      funnels.map((funnel) => funnel.id)
    )
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 })

    const settings = await saveLeadWelcomeSettings(admin, organization, parsed.settings)
    return NextResponse.json({ settings })
  } catch (error) {
    return adminErrorResponse(error)
  }
}

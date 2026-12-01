import { NextResponse } from "next/server"

import { accessEventsToCsv, parseAccessLogQuery } from "@/lib/admin/access-log"
import { listAccessEvents } from "@/lib/admin/access-log-store"
import { adminErrorResponse, requireCensioAdmin } from "@/lib/auth/require-censio-admin"
import { getOrganizationBySlug } from "@/lib/db/organizations-repository"
import { createAdminClient } from "@/lib/supabase/admin"

type RouteContext = { params: Promise<{ slug: string }> }

export async function GET(request: Request, context: RouteContext) {
  try {
    await requireCensioAdmin()
    const { slug } = await context.params
    const admin = createAdminClient()
    const organization = await getOrganizationBySlug(admin, slug)
    if (!organization) {
      return NextResponse.json({ error: "Organization not found" }, { status: 404 })
    }

    const url = new URL(request.url)
    const parsed = parseAccessLogQuery(url.searchParams)
    const result = await listAccessEvents(admin, {
      audience: "clients",
      range: parsed.range,
      event: parsed.event,
      q: parsed.q,
      page: parsed.page,
      from: parsed.from,
      to: parsed.to,
      hidePreview: parsed.hidePreview,
      organizationId: organization.id,
      includeSummary: parsed.format === "json",
      includeWorkspaceSummary: false,
      exportAll: parsed.format === "csv",
    })
    if (parsed.format === "csv") {
      return new NextResponse(accessEventsToCsv(result.events), {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": "attachment; filename=\"access-log.csv\"",
        },
      })
    }
    return NextResponse.json(result)
  } catch (error) {
    return adminErrorResponse(error)
  }
}

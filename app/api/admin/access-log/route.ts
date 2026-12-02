import { NextResponse } from "next/server"

import { accessEventsToCsv, parseAccessLogQuery } from "@/lib/admin/access-log"
import { listAccessEvents } from "@/lib/admin/access-log-store"
import { adminErrorResponse, requireCensioAdmin } from "@/lib/auth/require-censio-admin"
import { getOrganizationBySlug } from "@/lib/db/organizations-repository"
import { createAdminClient } from "@/lib/supabase/admin"

export async function GET(request: Request) {
  try {
    await requireCensioAdmin()
    const url = new URL(request.url)
    const parsed = parseAccessLogQuery(url.searchParams)
    const admin = createAdminClient()

    let organizationId: string | null = null
    if (parsed.audience === "clients" && parsed.clientSlug) {
      const organization = await getOrganizationBySlug(admin, parsed.clientSlug)
      if (!organization) {
        return NextResponse.json({ error: "Organization not found" }, { status: 404 })
      }
      organizationId = organization.id
    }

    const result = await listAccessEvents(admin, {
      audience: parsed.audience,
      range: parsed.range,
      event: parsed.event,
      q: parsed.q,
      page: parsed.page,
      from: parsed.from,
      to: parsed.to,
      organizationId,
      includeSummary:
        parsed.format === "json" &&
        parsed.includeSummary &&
        parsed.audience === "clients" &&
        organizationId !== null,
      includeWorkspaceSummary: parsed.format === "json" && parsed.includeSummary && organizationId === null,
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

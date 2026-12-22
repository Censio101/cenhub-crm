import { NextResponse } from "next/server"

import { parseLeadChangeLogQuery } from "@/lib/admin/lead-change-log"
import {
  leadChangeCustomFieldLabels,
  listLeadChangePeople,
  listLeadChanges,
} from "@/lib/admin/lead-change-log-store"
import { LEAD_CHANGE_LOG_PAGE_SIZE } from "@/lib/admin/lead-change-log"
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

    const query = parseLeadChangeLogQuery(new URL(request.url).searchParams)
    const [{ events, total }, people, fieldLabels] = await Promise.all([
      listLeadChanges(admin, organization.id, query),
      listLeadChangePeople(admin, organization.id),
      leadChangeCustomFieldLabels(admin, organization.id),
    ])

    return NextResponse.json({
      events,
      total,
      page: query.page,
      pageSize: LEAD_CHANGE_LOG_PAGE_SIZE,
      people,
      fieldLabels,
    })
  } catch (error) {
    const response = adminErrorResponse(error)
    if (response.status !== 500) return response
    console.error("GET activity-log failed:", error)
    return NextResponse.json({ error: "Failed to load lead changes" }, { status: 500 })
  }
}

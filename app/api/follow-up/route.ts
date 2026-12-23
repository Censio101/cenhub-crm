import { NextResponse } from "next/server"

import {
  organizationErrorResponse,
  requireOrganizationContext,
} from "@/lib/auth/require-organization-context"
import { listOverdueLeads } from "@/lib/follow-up/overdue-leads"
import { clientFollowUp } from "@/lib/follow-up/settings"
import { loadFollowUpSettings } from "@/lib/follow-up/settings-store"
import { loadFollowUpStats, type FollowUpPageData } from "@/lib/follow-up/stats"
import { createAdminClient } from "@/lib/supabase/admin"

const LEADS_SHOWN = 10

/** Numbers for the Follow-up page. The client comes from the session, never from the request. */
export async function GET() {
  try {
    const session = await requireOrganizationContext()
    const admin = createAdminClient()
    const organizationId = session.organization.id
    const followUp = clientFollowUp(await loadFollowUpSettings(admin, organizationId))
    if (!followUp?.showPage) return NextResponse.json({ error: "not_found" }, { status: 404 })

    const now = Date.now()
    const [overdue, stats] = await Promise.all([
      listOverdueLeads(admin, organizationId, followUp, now),
      loadFollowUpStats(admin, organizationId, now),
    ])
    const data: FollowUpPageData = {
      overdueCount: overdue.length,
      overdue: overdue.slice(0, LEADS_SHOWN),
      stats,
    }
    return NextResponse.json(data)
  } catch (error) {
    const orgResponse = organizationErrorResponse(error)
    if (orgResponse.status !== 500) return orgResponse
    return NextResponse.json({ error: "Failed to load follow-up" }, { status: 500 })
  }
}

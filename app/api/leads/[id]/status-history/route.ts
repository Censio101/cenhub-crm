import { NextResponse } from "next/server"

import {
  organizationErrorResponse,
  requireOrganizationContext,
} from "@/lib/auth/require-organization-context"
import type { StatusStep } from "@/lib/follow-up/history"
import { loadFollowUpSettings } from "@/lib/follow-up/settings-store"
import { isLeadStatusId } from "@/lib/leads"
import { createAdminClient } from "@/lib/supabase/admin"

type RouteContext = { params: Promise<{ id: string }> }

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const notFound = () => NextResponse.json({ error: "not_found" }, { status: 404 })

/** Every status one lead has had. The client comes from the session, never from the request. */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params
    const session = await requireOrganizationContext()
    if (!UUID.test(id)) return notFound()

    // Clients cannot read the events table, so the server reads it, limited to their own lead.
    const admin = createAdminClient()
    const organizationId = session.organization.id
    const [settings, lead, events] = await Promise.all([
      loadFollowUpSettings(admin, organizationId),
      admin
        .from("leads")
        .select("id")
        .eq("id", id)
        .eq("organization_id", organizationId)
        .is("deleted_at", null)
        .maybeSingle(),
      admin
        .from("lead_status_events")
        .select("to_status, changed_at, source")
        .eq("lead_id", id)
        .eq("organization_id", organizationId)
        .is("voided_at", null)
        .order("changed_at", { ascending: true })
        .order("id", { ascending: true }),
    ])
    if (lead.error) throw lead.error
    if (events.error) throw events.error
    if (!settings.showTimeInStatus || !lead.data) return notFound()

    const steps: StatusStep[] = []
    for (const event of events.data ?? []) {
      if (!isLeadStatusId(event.to_status)) continue
      steps.push({
        status: event.to_status,
        at: event.changed_at,
        baseline: event.source === "baseline",
      })
    }
    return NextResponse.json({ steps })
  } catch (error) {
    const orgResponse = organizationErrorResponse(error)
    if (orgResponse.status !== 500) return orgResponse
    return NextResponse.json({ error: "Failed to load status history" }, { status: 500 })
  }
}

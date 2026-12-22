import type { SupabaseClient } from "@supabase/supabase-js"

import {
  LEAD_CHANGE_LOG_PAGE_SIZE,
  LEAD_CHANGE_NO_PERSON,
  leadChangeWindow,
  type LeadChangeLogPerson,
  type LeadChangeLogQuery,
  type LeadChangeLogRow,
} from "@/lib/admin/lead-change-log"
import { searchFilter } from "@/lib/admin/access-log"
import type { LeadAuditAction, LeadAuditSource } from "@/lib/db/lead-audit-repository"
import { resolveLeadSheetForOrganization } from "@/lib/db/lead-sheet-repository"
import { parseLeadFieldChanges } from "@/lib/leads/lead-change-diff"

type EventRecord = {
  id: string
  action: LeadAuditAction
  source: LeadAuditSource
  lead_id: string | null
  lead_name: string | null
  lead_email: string | null
  lead_phone: string | null
  actor_user_id: string | null
  actor_name: string | null
  actor_email: string | null
  actor_role: string | null
  changes: unknown
  created_at: string
}

const SELECT =
  "id, action, source, lead_id, lead_name, lead_email, lead_phone, actor_user_id, actor_name, actor_email, actor_role, changes, created_at"

export async function listLeadChanges(
  admin: SupabaseClient,
  organizationId: string,
  query: LeadChangeLogQuery,
  now = new Date()
): Promise<{ events: LeadChangeLogRow[]; total: number }> {
  const window = leadChangeWindow(query, now)
  const start = (query.page - 1) * LEAD_CHANGE_LOG_PAGE_SIZE

  let request = admin
    .from("lead_audit_events")
    .select(SELECT, { count: "exact" })
    .eq("organization_id", organizationId)

  if (window.start) request = request.gte("created_at", window.start)
  if (window.end) request = request.lt("created_at", window.end)
  if (query.action) request = request.eq("action", query.action)
  if (query.person === LEAD_CHANGE_NO_PERSON) {
    // A removed user has no id left on their rows, but still has a name or email.
    request = request
      .in("source", ["webhook", "meta", "import", "system"])
      .is("actor_user_id", null)
      .is("actor_name", null)
      .is("actor_email", null)
  } else if (query.person) request = request.eq("actor_user_id", query.person)
  const search = searchFilter(
    ["lead_name", "lead_email", "lead_phone", "actor_name", "actor_email"],
    query.q
  )
  if (search) request = request.or(search)
  // Edits saved before change details existed say nothing useful. Hidden unless asked for.
  if (!query.includeOlder) {
    request = request.or("action.neq.updated,changes.not.is.null")
  }

  const { data, error, count } = await request
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(start, start + LEAD_CHANGE_LOG_PAGE_SIZE - 1)

  if (error) throw error

  const events = ((data ?? []) as EventRecord[]).map((row) => ({
    id: row.id,
    action: row.action,
    source: row.source,
    leadId: row.lead_id,
    leadName: row.lead_name,
    leadEmail: row.lead_email,
    leadPhone: row.lead_phone,
    actorUserId: row.actor_user_id,
    actorName: row.actor_name,
    actorEmail: row.actor_email,
    actorRole: row.actor_role,
    changes: parseLeadFieldChanges(row.changes),
    createdAt: row.created_at,
  }))

  return { events, total: count ?? events.length }
}

/** People who can be picked in the person filter: the client's users and Censio admins. */
export async function listLeadChangePeople(
  admin: SupabaseClient,
  organizationId: string
): Promise<LeadChangeLogPerson[]> {
  const { data, error } = await admin
    .from("profiles")
    .select("id, full_name, email, role")
    .or(`organization_id.eq.${organizationId},role.eq.censio_admin`)
    .order("full_name", { ascending: true })

  if (error) throw error

  return ((data ?? []) as { id: string; full_name: string | null; email: string | null }[]).map(
    (profile) => ({
      id: profile.id,
      name: profile.full_name?.trim() || null,
      email: profile.email,
    })
  )
}

/** Custom field labels from the client's lead sheet, keyed by field key. */
export async function leadChangeCustomFieldLabels(
  admin: SupabaseClient,
  organizationId: string
): Promise<Record<string, string>> {
  const sheet = await resolveLeadSheetForOrganization(admin, organizationId)
  const labels: Record<string, string> = {}
  for (const column of sheet?.columns ?? []) {
    if (column.kind === "custom") labels[column.customField.fieldKey] = column.customField.label
  }
  return labels
}

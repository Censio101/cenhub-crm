import type { SupabaseClient } from "@supabase/supabase-js"

import type { LeadFieldChange } from "@/lib/leads/lead-change-diff"
import { createAdminClient } from "@/lib/supabase/admin"

export type LeadAuditAction =
  | "created"
  | "updated"
  | "soft_deleted"
  | "restored"
  | "hard_deleted"

export type LeadAuditSource = "api" | "webhook" | "import" | "meta" | "system"

export type LeadAuditContext = {
  actorUserId?: string | null
  actorRole?: string | null
  /** Name and email at the time of the change, so the log still reads well if the user is removed. */
  actorName?: string | null
  actorEmail?: string | null
  source?: LeadAuditSource
  metadata?: Record<string, unknown>
}

/** The signed-in person behind a change. Routes build this from their session. */
export type LeadChangeActor = {
  userId: string | null
  role: string | null
  fullName: string | null
  email: string | null
}

export function leadAuditActor(
  actor: LeadChangeActor,
  source: LeadAuditSource = "api"
): LeadAuditContext {
  return {
    actorUserId: actor.userId,
    actorRole: actor.role,
    actorName: actor.fullName,
    actorEmail: actor.email,
    source,
  }
}

/** The lead's name, email and phone, kept on the history row so a deleted lead can still be identified. */
export function leadAuditSnapshot(
  lead: { full_name?: string | null; email?: string | null; phone?: string | null } | null | undefined
) {
  return {
    leadName: lead?.full_name ?? null,
    leadEmail: lead?.email ?? null,
    leadPhone: lead?.phone ?? null,
  }
}

type LeadAuditDetails = {
  leadName?: string | null
  /** Email and phone at the time, so a deleted lead can still be identified. */
  leadEmail?: string | null
  leadPhone?: string | null
  /** Field changes for an edit. Null when the caller has no details (for example a delete). */
  changes?: LeadFieldChange[] | null
}

export type LeadAuditEntry = {
  /** Null once the lead is permanently deleted; the old id then goes in `context.metadata`. */
  leadId: string | null
  action: LeadAuditAction
  context?: LeadAuditContext
  details?: LeadAuditDetails
}

/** Rows per insert, so one very large import does not become one very large request. */
const AUDIT_INSERT_SIZE = 500

/**
 * Best-effort history rows, many per request; never throws into the caller's path.
 *
 * Written with the service role: migration 096 closed the table to client sessions, so a row can
 * only come from the server and cannot be forged by a signed-in user.
 */
export async function recordLeadAuditEvents(
  organizationId: string,
  entries: readonly LeadAuditEntry[]
): Promise<void> {
  const rows = entries.map(({ leadId, action, context = {}, details = {} }) => ({
    organization_id: organizationId,
    lead_id: leadId,
    action,
    actor_user_id: context.actorUserId ?? null,
    actor_role: context.actorRole ?? null,
    actor_name: context.actorName?.trim() || null,
    actor_email: context.actorEmail?.trim() || null,
    source: context.source ?? "api",
    metadata: context.metadata ?? {},
    lead_name: details.leadName?.trim() || null,
    lead_email: details.leadEmail?.trim() || null,
    lead_phone: details.leadPhone?.trim() || null,
    changes: details.changes ?? null,
  }))

  try {
    const admin = createAdminClient()
    for (let start = 0; start < rows.length; start += AUDIT_INSERT_SIZE) {
      const { error } = await admin
        .from("lead_audit_events")
        .insert(rows.slice(start, start + AUDIT_INSERT_SIZE))
      if (error) console.error("recordLeadAuditEvents failed:", error.message)
    }
  } catch (err) {
    console.error("recordLeadAuditEvents failed:", err)
  }
}

type RemovedLead = {
  id: string
  full_name: string | null
  email: string | null
  phone: string | null
}

/**
 * History for leads that are already gone. Call it after the delete, with the rows the delete
 * returned. `lead_id` stays empty because the lead no longer exists to point at.
 */
export async function recordLeadsHardDeleted(
  organizationId: string,
  removed: readonly RemovedLead[],
  context: LeadAuditContext
): Promise<void> {
  await recordLeadAuditEvents(
    organizationId,
    removed.map((lead) => ({
      leadId: null,
      action: "hard_deleted" as const,
      context: { ...context, metadata: { ...context.metadata, leadId: lead.id } },
      details: leadAuditSnapshot(lead),
    }))
  )
}

export async function recordLeadAuditEvent(
  _supabase: SupabaseClient,
  organizationId: string,
  leadId: string | null,
  action: LeadAuditAction,
  context: LeadAuditContext = {},
  details: LeadAuditDetails = {}
): Promise<void> {
  await recordLeadAuditEvents(organizationId, [{ leadId, action, context, details }])
}

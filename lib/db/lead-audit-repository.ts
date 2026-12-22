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

/**
 * Best-effort history row; never throws into the caller's path.
 *
 * Written with the service role: migration 096 closed the table to client sessions, so a row can
 * only come from the server and cannot be forged by a signed-in user.
 */
export async function recordLeadAuditEvent(
  _supabase: SupabaseClient,
  organizationId: string,
  leadId: string | null,
  action: LeadAuditAction,
  context: LeadAuditContext = {},
  details: LeadAuditDetails = {}
): Promise<void> {
  try {
    const { error } = await createAdminClient().from("lead_audit_events").insert({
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
    })
    if (error) console.error("recordLeadAuditEvent failed:", error.message)
  } catch (err) {
    console.error("recordLeadAuditEvent failed:", err)
  }
}

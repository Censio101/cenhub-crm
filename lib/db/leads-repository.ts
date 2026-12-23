import type { SupabaseClient } from "@supabase/supabase-js"

import { syncCustomerForWonLead } from "@/lib/db/customers-sync"
import {
  leadAuditSnapshot,
  recordLeadAuditEvent,
  recordLeadsHardDeleted,
  type LeadAuditContext,
} from "@/lib/db/lead-audit-repository"
import { fetchAllRows } from "@/lib/db/fetch-all-rows"
import { applyWonDateForStatusChange } from "@/lib/db/won-date"
import {
  filterPatchForLockedLead,
  leadPatchToRow,
  leadRowToLead,
  leadToInsertRow,
  type LeadPatch,
} from "@/lib/db/lead-mapper"
import type { LeadRow } from "@/lib/db/types"
import { diffLeadRows } from "@/lib/leads/lead-change-diff"
import { MOCK_LEADS, type Lead } from "@/lib/leads"
import { queueLeadStageEventsAfterResponse } from "@/lib/meta/capi-outbox"
import { createAdminClient } from "@/lib/supabase/admin"
import { isSupabaseConfigured } from "@/lib/supabase/config"

/** Name, email and phone for a lead that is about to be deleted. Best-effort. */
async function leadSnapshotForAudit(organizationId: string, leadId: string) {
  const { data } = await createAdminClient()
    .from("leads")
    .select("full_name, email, phone")
    .eq("id", leadId)
    .eq("organization_id", organizationId)
    .maybeSingle()
  return leadAuditSnapshot(data)
}

export async function getLeadById(
  supabase: SupabaseClient,
  organizationId: string,
  leadId: string
): Promise<Lead | null> {
  const { data, error } = await supabase
    .from("leads")
    .select("*")
    .eq("id", leadId)
    .eq("organization_id", organizationId)
    .is("deleted_at", null)
    .maybeSingle()

  if (error) throw error
  return data ? leadRowToLead(data as LeadRow) : null
}

export async function listLeadsForOrganization(
  supabase: SupabaseClient,
  organizationId: string
): Promise<Lead[]> {
  const rows = await fetchAllRows<LeadRow>((from, to) =>
    supabase
      .from("leads")
      .select("*", { count: "exact" })
      .eq("organization_id", organizationId)
      .is("deleted_at", null)
      .order("lead_date", { ascending: false })
      .order("lead_time", { ascending: false, nullsFirst: false })
      .order("id", { ascending: true })
      .range(from, to)
  )
  return rows.map(leadRowToLead)
}

export function listMockLeads(): Lead[] {
  return MOCK_LEADS
}

export async function createLead(
  supabase: SupabaseClient,
  organizationId: string,
  lead: Lead,
  options: {
    legacyId?: string | null
    leadFunnelId?: string | null
    funnelSourceLabel?: string | null
    audit?: LeadAuditContext
  } = {}
): Promise<Lead> {
  const { audit, ...insertOptions } = options
  const row = leadToInsertRow(lead, organizationId, lead.source ?? "manual", insertOptions)
  const { data, error } = await supabase
    .from("leads")
    .insert(row)
    .select("*")
    .single()

  if (error) throw error
  const inserted = data as LeadRow
  await syncCustomerForWonLead(inserted)
  queueLeadStageEventsAfterResponse(inserted, null)
  await recordLeadAuditEvent(
    supabase,
    organizationId,
    inserted.id,
    "created",
    { ...audit, source: audit?.source ?? "api" },
    leadAuditSnapshot(inserted)
  )
  return leadRowToLead(inserted)
}

export async function updateLeadById(
  supabase: SupabaseClient,
  organizationId: string,
  leadId: string,
  patch: LeadPatch,
  audit: LeadAuditContext = {}
): Promise<Lead> {
  const { data: existing, error: fetchError } = await supabase
    .from("leads")
    .select("*")
    .eq("id", leadId)
    .eq("organization_id", organizationId)
    .is("deleted_at", null)
    .maybeSingle()

  if (fetchError) throw fetchError
  if (!existing) throw new Error("Lead not found")

  const row = existing as LeadRow
  const safePatch = filterPatchForLockedLead(patch, row)
  const rowPatch = leadPatchToRow(safePatch)
  delete (rowPatch as Record<string, unknown>).deleted_at
  delete (rowPatch as Record<string, unknown>).deleted_by

  const nextStatus = (rowPatch.status ?? row.status) as string
  const wonDateChange = applyWonDateForStatusChange(
    row.status,
    nextStatus,
    row.won_date
  )
  if (wonDateChange !== undefined) {
    rowPatch.won_date = wonDateChange
  }

  if (Object.keys(rowPatch).length === 0) {
    return leadRowToLead(row)
  }

  const { data: updated, error: updateError } = await supabase
    .from("leads")
    .update(rowPatch)
    .eq("id", leadId)
    .eq("organization_id", organizationId)
    .is("deleted_at", null)
    .select("*")
    .single()

  if (updateError) throw updateError

  const updatedRow = updated as LeadRow
  await syncCustomerForWonLead(updatedRow)
  queueLeadStageEventsAfterResponse(updatedRow, row.status)
  // Only a save that really changed a value goes in the history.
  const changes = diffLeadRows(row, updatedRow)
  if (changes.length > 0) {
    await recordLeadAuditEvent(
      supabase,
      organizationId,
      leadId,
      "updated",
      { ...audit, source: audit.source ?? "api" },
      { ...leadAuditSnapshot(updatedRow), changes }
    )
  }

  return leadRowToLead(updatedRow)
}

export async function deleteLeadById(
  supabase: SupabaseClient,
  organizationId: string,
  leadId: string,
  audit: LeadAuditContext = {}
): Promise<void> {
  const snapshot = await leadSnapshotForAudit(organizationId, leadId)
  const { error: rpcError } = await supabase.rpc("soft_delete_lead", { p_lead_id: leadId })
  if (rpcError) {
    const msg = rpcError.message ?? "Failed to delete lead"
    if (msg.includes("forbidden")) throw new Error("forbidden")
    if (msg.includes("not found")) throw new Error("Lead not found")
    throw rpcError
  }

  const admin = createAdminClient()
  const { data: archived } = await admin
    .from("leads")
    .select("deleted_at")
    .eq("id", leadId)
    .eq("organization_id", organizationId)
    .maybeSingle()
  const hasDeletedAt = Boolean(
    archived && typeof archived === "object" && "deleted_at" in archived && archived.deleted_at
  )
  if (!hasDeletedAt) {
    throw new Error("soft delete not applied")
  }

  await admin.from("customers").delete().eq("lead_id", leadId)

  await recordLeadAuditEvent(
    supabase,
    organizationId,
    leadId,
    "soft_deleted",
    { ...audit, source: audit.source ?? "api" },
    snapshot
  )
}

/** Censio admin: permanently remove rows (bulk cleanup). */
export async function hardDeleteLeadsByIds(
  supabase: SupabaseClient,
  organizationId: string,
  leadIds: readonly string[],
  audit: LeadAuditContext = {}
): Promise<number> {
  if (leadIds.length === 0) return 0

  const admin = createAdminClient()
  await admin.from("customers").delete().in("lead_id", [...leadIds])

  const { data: removed, error } = await supabase
    .from("leads")
    .delete()
    .eq("organization_id", organizationId)
    .in("id", [...leadIds])
    .select("id, full_name, email, phone")

  if (error) throw error
  await recordLeadsHardDeleted(organizationId, removed ?? [], audit)
  return removed?.length ?? 0
}

/** @deprecated Prefer deleteLeadById (soft). Kept for call sites that expect a count. */
export async function deleteLeadsByIds(
  supabase: SupabaseClient,
  organizationId: string,
  leadIds: readonly string[],
  audit: LeadAuditContext = {}
): Promise<number> {
  let deleted = 0
  for (const id of leadIds) {
    await deleteLeadById(supabase, organizationId, id, audit)
    deleted += 1
  }
  return deleted
}

export async function restoreLeadById(
  supabase: SupabaseClient,
  organizationId: string,
  leadId: string,
  audit: LeadAuditContext = {}
): Promise<Lead> {
  const { data, error } = await supabase
    .from("leads")
    .update({ deleted_at: null, deleted_by: null })
    .eq("id", leadId)
    .eq("organization_id", organizationId)
    .not("deleted_at", "is", null)
    .select("*")
    .single()

  if (error) throw error
  const row = data as LeadRow
  await syncCustomerForWonLead(row)
  await recordLeadAuditEvent(
    supabase,
    organizationId,
    leadId,
    "restored",
    { ...audit, source: audit.source ?? "api" },
    leadAuditSnapshot(row)
  )
  return leadRowToLead(row)
}

export function usesDatabaseLeads(): boolean {
  return isSupabaseConfigured()
}

/** Finds a lead by its external identity (`legacy_id`), scoped to one organization. */
export async function findLeadIdByLegacyId(
  supabase: SupabaseClient,
  organizationId: string,
  legacyId: string
): Promise<string | null> {
  const { data, error } = await supabase
    .from("leads")
    .select("id")
    .eq("organization_id", organizationId)
    .eq("legacy_id", legacyId)
    .is("deleted_at", null)
    .maybeSingle()

  if (error) throw error
  return (data?.id as string | undefined) ?? null
}

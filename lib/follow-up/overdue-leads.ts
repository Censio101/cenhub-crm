import type { SupabaseClient } from "@supabase/supabase-js"

import { fetchAllRows } from "@/lib/db/fetch-all-rows"
import {
  compareMostOverdueFirst,
  HOUR_MS,
  isOverdue,
  limitHours,
  type FollowUpClock,
} from "@/lib/follow-up/rules"
import { isLeadStatusId, LEAD_STATUSES, type LeadStatusId } from "@/lib/leads"

export type OverdueLead = {
  id: string
  fullName: string
  status: LeadStatusId
  statusChangedAt: string
  salesPrice: number | null
}

type Row = {
  id: string
  full_name: string | null
  status: string
  status_changed_at: string
  sales_price: number | string | null
}

/**
 * One client's overdue leads, most over the limit first. The database only narrows the list down;
 * the shared rules decide, so the number matches the lead sheet.
 */
export async function listOverdueLeads(
  admin: SupabaseClient,
  organizationId: string,
  clock: FollowUpClock,
  now: number
): Promise<OverdueLead[]> {
  const timed = LEAD_STATUSES.filter((status) => limitHours(status.id, clock.limits) !== null)
  if (timed.length === 0) return []
  const shortest = Math.min(...timed.map((status) => limitHours(status.id, clock.limits) ?? Infinity))
  const latestStart = now - shortest * HOUR_MS
  // Counting started too recently for anything to be overdue.
  if (clock.countingFrom && Date.parse(clock.countingFrom) > latestStart) return []

  const rows = await fetchAllRows<Row>((from, to) =>
    admin
      .from("leads")
      .select("id, full_name, status, status_changed_at, sales_price", { count: "exact" })
      .eq("organization_id", organizationId)
      .is("deleted_at", null)
      .in("status", timed.map((status) => status.id))
      .lt("status_changed_at", new Date(latestStart).toISOString())
      .order("status_changed_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to)
  )

  const leads: OverdueLead[] = []
  for (const row of rows) {
    if (!isLeadStatusId(row.status)) continue
    leads.push({
      id: row.id,
      fullName: row.full_name?.trim() ?? "",
      status: row.status,
      statusChangedAt: row.status_changed_at,
      salesPrice: row.sales_price === null ? null : Number(row.sales_price),
    })
  }
  return leads
    .filter((lead) => isOverdue(lead, clock, now))
    .sort((a, b) => compareMostOverdueFirst(a, b, clock))
}

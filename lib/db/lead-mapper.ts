import { randomUUID } from "node:crypto"

import type { LeadRow } from "@/lib/db/types"
import {
  isLeadPlatformId,
  isLeadSegmentId,
  isLeadStatusId,
  type Lead,
  type LeadPlatformId,
  type LeadSegmentId,
  type LeadStatusId,
} from "@/lib/leads"
import { wonDateForNewLead } from "@/lib/db/won-date"
import { leadFieldHasValue } from "@/lib/leads/lead-field-values"
import { isServiceId, type ServiceId } from "@/lib/performance/services"
import { normalizeSessionStatusInCustomFields } from "@/lib/leads/session-status-display"

export const META_LOCKED_FIELDS = [
  "date",
  "fullName",
  "email",
  "phone",
  "segment",
  "companyName",
  "address",
  "zipCode",
  "city",
  "metaAdId",
] as const

export type LeadPatch = Partial<{
  date: string
  time: string | null
  fullName: string
  email: string
  phone: string
  segment: LeadSegmentId | ""
  companyName: string
  address: string
  zipCode: string
  city: string
  serviceIds: string[]
  serviceLabels: string[]
  service: ServiceId | ""
  platform: LeadPlatformId | ""
  metaAdId: string
  status: LeadStatusId
  salesPrice: number | null
  profit: number | null
  ltv: number | null
  customFields: Record<string, unknown>
  /** Set by the funnel webhook only; never by a client edit. */
  formStepsDone: number | null
  /** Set by the funnel webhook only; never by a client edit. */
  formStatus: "partial" | "complete" | null
}>

export function leadRowToLead(row: LeadRow): Lead {
  const serviceLegacy = isServiceId(row.service_legacy) ? row.service_legacy : ""

  return {
    id: row.id,
    date: row.lead_date,
    time: row.lead_time ?? undefined,
    fullName: row.full_name,
    email: row.email,
    phone: row.phone,
    segment: isLeadSegmentId(row.segment) ? row.segment : "",
    companyName: row.company_name,
    address: row.address,
    zipCode: row.zip_code,
    city: row.city,
    serviceIds: row.service_ids ?? [],
    serviceLabels: row.service_labels ?? [],
    service: serviceLegacy,
    platform: isLeadPlatformId(row.platform) ? row.platform : "",
    metaAdId: row.meta_ad_id,
    metaFormId: row.meta_form_id ?? undefined,
    metaExtra: row.meta_extra ?? {},
    status: isLeadStatusId(row.status) ? row.status : "new_waiting_call",
    statusChangedAt: row.status_changed_at ?? null,
    wonDate: row.won_date ?? null,
    salesPrice: row.sales_price,
    profit: row.profit,
    ltv: row.ltv,
    source: row.source,
    lockedFields: row.locked_fields ?? [],
    customFields: normalizeSessionStatusInCustomFields(row.custom_fields ?? {}),
    formStepsDone: row.form_steps_done ?? null,
    formStatus: row.form_status ?? null,
    leadFunnelId: row.lead_funnel_id ?? null,
    funnelSourceLabel: row.funnel_source_label ?? null,
  }
}

export function isLeadFieldLocked(
  lead: Pick<Lead, "source" | "lockedFields">,
  field: keyof LeadPatch
): boolean {
  if (lead.source !== "meta") return false
  return META_LOCKED_FIELDS.includes(field as (typeof META_LOCKED_FIELDS)[number])
}

export function leadPatchToRow(
  patch: LeadPatch
): Partial<
  Pick<
    LeadRow,
    | "lead_date"
    | "lead_time"
    | "full_name"
    | "email"
    | "phone"
    | "segment"
    | "company_name"
    | "address"
    | "zip_code"
    | "city"
    | "service_ids"
    | "service_labels"
    | "service_legacy"
    | "platform"
    | "meta_ad_id"
    | "status"
    | "won_date"
    | "sales_price"
    | "profit"
    | "ltv"
    | "custom_fields"
    | "form_steps_done"
    | "form_status"
  >
> {
  const next: Partial<LeadRow> = {}

  if (patch.date !== undefined) next.lead_date = patch.date
  if (patch.time !== undefined) next.lead_time = patch.time
  if (patch.fullName !== undefined) next.full_name = patch.fullName
  if (patch.email !== undefined) next.email = patch.email
  if (patch.phone !== undefined) next.phone = patch.phone
  if (patch.segment !== undefined) next.segment = patch.segment
  if (patch.companyName !== undefined) next.company_name = patch.companyName
  if (patch.address !== undefined) next.address = patch.address
  if (patch.zipCode !== undefined) next.zip_code = patch.zipCode
  if (patch.city !== undefined) next.city = patch.city
  if (patch.serviceIds !== undefined) next.service_ids = patch.serviceIds
  if (patch.serviceLabels !== undefined) next.service_labels = patch.serviceLabels
  if (patch.service !== undefined) next.service_legacy = patch.service
  if (patch.platform !== undefined) next.platform = patch.platform
  if (patch.metaAdId !== undefined) next.meta_ad_id = patch.metaAdId
  if (patch.status !== undefined) next.status = patch.status
  if (patch.salesPrice !== undefined) next.sales_price = patch.salesPrice
  if (patch.profit !== undefined) next.profit = patch.profit
  if (patch.ltv !== undefined) next.ltv = patch.ltv
  if (patch.customFields !== undefined) {
    next.custom_fields = normalizeSessionStatusInCustomFields(patch.customFields)
  }
  if (patch.formStepsDone !== undefined) next.form_steps_done = patch.formStepsDone
  if (patch.formStatus !== undefined) next.form_status = patch.formStatus

  return next
}

export function leadToInsertRow(
  lead: Lead,
  organizationId: string,
  source: LeadRow["source"] = "demo",
  options: {
    /** Stable external identity (unique per organization); enables duplicate protection. */
    legacyId?: string | null
    leadFunnelId?: string | null
    funnelSourceLabel?: string | null
  } = {}
): Omit<LeadRow, "created_at" | "updated_at"> {
  const legacyId = options.legacyId
  return {
    id: lead.id.includes("-") && lead.id.length === 36 ? lead.id : randomUUID(),
    organization_id: organizationId,
    legacy_id: legacyId ?? (lead.id.startsWith("lead-") ? lead.id : null),
    lead_date: lead.date,
    lead_time: lead.time ?? null,
    full_name: lead.fullName,
    email: lead.email,
    phone: lead.phone,
    segment: lead.segment,
    company_name: lead.companyName,
    address: lead.address,
    zip_code: lead.zipCode,
    city: lead.city,
    service_ids: lead.serviceIds,
    service_labels: lead.serviceLabels ?? [],
    service_legacy: lead.service ?? "",
    platform: lead.platform,
    meta_ad_id: lead.metaAdId,
    status: lead.status,
    won_date: lead.wonDate ?? wonDateForNewLead(lead.status, lead.date),
    sales_price: lead.salesPrice,
    profit: lead.profit,
    ltv: lead.ltv,
    source,
    locked_fields: source === "meta" ? [...META_LOCKED_FIELDS] : [],
    meta_form_id: lead.metaFormId ?? null,
    meta_extra: lead.metaExtra ?? {},
    custom_fields: normalizeSessionStatusInCustomFields(lead.customFields ?? {}),
    form_steps_done: lead.formStepsDone ?? null,
    form_status: lead.formStatus ?? null,
    import_id: null,
    lead_funnel_id: options.leadFunnelId ?? lead.leadFunnelId ?? null,
    funnel_source_label: options.funnelSourceLabel ?? lead.funnelSourceLabel ?? null,
  }
}

export function filterPatchForLockedLead(patch: LeadPatch, row: LeadRow): LeadPatch {
  if (row.source !== "meta") return patch

  const lead = leadRowToLead(row)
  const alwaysAllowed = new Set([
    "serviceIds",
    "serviceLabels",
    "service",
    "status",
    "salesPrice",
    "profit",
    "ltv",
    "customFields",
  ])
  const next: LeadPatch = {}

  for (const [key, value] of Object.entries(patch) as [
    keyof LeadPatch,
    LeadPatch[keyof LeadPatch],
  ][]) {
    if (value === undefined) continue
    if (alwaysAllowed.has(key)) {
      ;(next as Record<string, unknown>)[key] = value
      continue
    }
    // CRM users may correct fields Meta filled; a later Meta sync can still refresh them.
    if (
      META_LOCKED_FIELDS.includes(key as (typeof META_LOCKED_FIELDS)[number]) &&
      leadFieldHasValue(lead, key)
    ) {
      ;(next as Record<string, unknown>)[key] = value
    }
  }

  return next
}

export function isFieldLocked(row: LeadRow, field: keyof LeadPatch): boolean {
  if (row.source !== "meta") return false
  return META_LOCKED_FIELDS.includes(field as (typeof META_LOCKED_FIELDS)[number])
}

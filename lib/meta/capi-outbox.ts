import type { SupabaseClient } from "@supabase/supabase-js"
import { after } from "next/server"

import { getMetaConfigRow } from "@/lib/db/meta-config-repository"
import type { LeadRow } from "@/lib/db/types"
import { isLiveProductionApp } from "@/lib/env/deploy-target"
import { isQualifiedStatus } from "@/lib/leads"
import {
  CAPI_CURRENCY,
  CAPI_MAX_ATTEMPTS,
  CAPI_MAX_EVENT_AGE_MS,
  CAPI_NEW_EVENT_NAME,
  CAPI_QUALIFIED_EVENT_NAME,
  CAPI_QUALIFIED_MAX_LEAD_AGE_MS,
  CAPI_TEST_EVENT_NAME,
  CAPI_WON_EVENT_NAME,
  buildLeadEvent,
  isEventExpired,
  leadMatchKind,
  matchLead,
  metaLeadIdFromLead,
  postCapiEvents,
  resolveEventTime,
  type CapiSendResult,
} from "@/lib/meta/conversions-api"
import { resolveMarketingAccessTokenForConfig } from "@/lib/meta/resolve-page-access-token"
import { createAdminClient } from "@/lib/supabase/admin"

export type CapiEventRow = {
  id: string
  organization_id: string
  lead_id: string
  /** Empty for a landing page lead: it is matched by its ad click instead. */
  meta_lead_id: string
  event_name: string
  event_time: string
  value: number | null
  currency: string
  status: "pending" | "sent" | "failed" | "skipped" | "expired"
  attempts: number
  last_error: string | null
  skip_reason: string | null
  created_at: string
  sent_at: string | null
}

export type CapiSkipReason =
  "not_from_meta" | "no_pixel" | "not_production" | "lead_deleted" | "switched_off"

/**
 * Runs a task after the response was sent (so saving a lead is never slowed down or failed by
 * Meta). Outside a web request (scripts) it simply runs in the background.
 */
export function runAfterResponse(task: () => Promise<void>) {
  const safe = async () => {
    try {
      await task()
    } catch (error) {
      console.error("Meta conversions task failed:", error)
    }
  }
  try {
    after(safe)
  } catch {
    void safe()
  }
}

type SendContext = { pixelId: string; token: string }
type ContextError = "switched_off" | "no_pixel" | "no_token"

async function loadSendContext(
  admin: SupabaseClient,
  organizationId: string,
  cache: Map<string, SendContext | ContextError>
): Promise<SendContext | ContextError> {
  const cached = cache.get(organizationId)
  if (cached) return cached

  const row = await getMetaConfigRow(admin, organizationId)
  let result: SendContext | ContextError
  if (!row?.capi_enabled) {
    result = "switched_off"
  } else if (!row.meta_pixel_id?.trim()) {
    result = "no_pixel"
  } else {
    const token = resolveMarketingAccessTokenForConfig(row)
    result = token ? { pixelId: row.meta_pixel_id.trim(), token } : "no_token"
  }
  cache.set(organizationId, result)
  return result
}

/** Sends one queued event and records the outcome on its row. */
export async function sendQueuedCapiEvent(
  admin: SupabaseClient,
  row: CapiEventRow,
  context: SendContext,
  now: number = Date.now()
): Promise<"sent" | "failed" | "expired" | "skipped"> {
  const eventTimeMs = Date.parse(row.event_time)
  if (isEventExpired(eventTimeMs, now)) {
    await admin.from("meta_capi_events").update({ status: "expired" }).eq("id", row.id)
    return "expired"
  }

  // Read now, so contact details are never copied into the event table.
  const { data: lead, error: leadError } = await admin
    .from("leads")
    .select("legacy_id, source, email, phone, custom_fields, created_at")
    .eq("id", row.lead_id)
    .is("deleted_at", null)
    .maybeSingle()
  if (leadError) throw leadError
  const match = lead ? matchLead(lead as LeadRow) : null
  if (!match) {
    await admin
      .from("meta_capi_events")
      .update({ status: "skipped", skip_reason: lead ? "not_from_meta" : "lead_deleted" })
      .eq("id", row.id)
    return "skipped"
  }

  const event = buildLeadEvent({
    eventName: row.event_name,
    eventId: row.id,
    eventTimeMs,
    match,
    value: row.value === null ? null : Number(row.value),
    currency: row.currency,
  })
  const result: CapiSendResult = await postCapiEvents(context.pixelId, context.token, [event])

  if (result.ok) {
    await admin
      .from("meta_capi_events")
      .update({
        status: "sent",
        sent_at: new Date(now).toISOString(),
        attempts: row.attempts + 1,
        last_error: null,
        meta_response: result.body,
      })
      .eq("id", row.id)
    return "sent"
  }

  await admin
    .from("meta_capi_events")
    .update({
      status: "failed",
      // A permanent error (for example an invalid lead ID) is not retried again.
      attempts: result.permanent ? CAPI_MAX_ATTEMPTS : row.attempts + 1,
      last_error: result.error,
      meta_response: result.body,
    })
    .eq("id", row.id)
  return "failed"
}

/** What a lead looked like before a save. Null for a lead that was just created. */
export type PreviousLead = Pick<LeadRow, "status" | "sales_price"> | null

type Step = { eventName: string; value: number | null; skipReason: CapiSkipReason | null }

const hasPrice = (lead: Pick<LeadRow, "sales_price">) =>
  Number.isFinite(Number(lead.sales_price)) && Number(lead.sales_price) > 0

/** When the lead arrived at Meta or on the page, which can be long before it was saved here. */
function arrivedMs(lead: Pick<LeadRow, "lead_date" | "lead_time" | "created_at">): number {
  const written = Date.parse(`${lead.lead_date}T${lead.lead_time?.slice(0, 5) || "00:00"}:00Z`)
  return Number.isNaN(written) ? Date.parse(lead.created_at) : written
}

/**
 * The steps this save should report, in the order they happen. Steps before the one that was
 * reached come along, so a lead that goes straight to Won still tells the whole story; the
 * database drops the ones Meta already has.
 *
 * Only a change counts. Editing a lead that was won long ago must not report an old sale as new.
 */
export function leadStepsToReport(
  lead: LeadRow,
  previous: PreviousLead,
  now: number = Date.now()
): Step[] {
  const isNew = previous === null
  const qualified = isQualifiedStatus(lead.status) && !isQualifiedStatus(previous?.status)
  const won = lead.status === "won" && (previous?.status !== "won" || !hasPrice(previous))
  if (!isNew && !qualified && !won) return []

  const kind = leadMatchKind(lead)
  if (!kind) {
    return won
      ? [{ eventName: CAPI_WON_EVENT_NAME, value: null, skipReason: "not_from_meta" }]
      : []
  }

  const steps: Step[] = []
  const add = (eventName: string, value: number | null = null) =>
    steps.push({ eventName, value, skipReason: null })
  // A landing page already reports its new leads through the pixel. The age check keeps an import
  // of old Meta leads quiet.
  if (kind === "lead_id" && now - arrivedMs(lead) < CAPI_MAX_EVENT_AGE_MS) add(CAPI_NEW_EVENT_NAME)
  if (qualified || won) {
    // After 28 days it no longer helps Meta.
    const age = now - Date.parse(lead.created_at)
    if (!(age > CAPI_QUALIFIED_MAX_LEAD_AGE_MS)) add(CAPI_QUALIFIED_EVENT_NAME)
  }
  // No price yet: the sale is reported when the price is filled in.
  if (won && hasPrice(lead)) add(CAPI_WON_EVENT_NAME, Number(lead.sales_price))
  return steps
}

/** Records the steps of one save and tries to send them right away, in order. */
export async function queueLeadStageEvents(lead: LeadRow, previous: PreviousLead): Promise<void> {
  const now = Date.now()
  const steps = leadStepsToReport(lead, previous, now)
  if (steps.length === 0) return

  const admin = createAdminClient()
  const config = await getMetaConfigRow(admin, lead.organization_id)
  if (!config?.capi_enabled) return
  const blocked: CapiSkipReason | null = !config.meta_pixel_id?.trim()
    ? "no_pixel"
    : !isLiveProductionApp()
      ? "not_production"
      : null

  const queued: CapiEventRow[] = []
  for (const [index, step] of steps.entries()) {
    const skipReason = step.skipReason ?? blocked
    // Without a pixel only the sale is worth showing as skipped.
    if (skipReason === "no_pixel" && step.eventName !== CAPI_WON_EVENT_NAME) continue
    // One second apart, so Meta sees them in order.
    const eventTimeMs = resolveEventTime({
      nowMs: now - (steps.length - 1 - index) * 1000,
      leadCreatedMs: Date.parse(lead.created_at) + index * 1000,
    })
    const event = {
      meta_lead_id: metaLeadIdFromLead(lead) ?? "",
      event_time: new Date(eventTimeMs).toISOString(),
      value: step.value,
      currency: CAPI_CURRENCY,
      status: skipReason ? "skipped" : "pending",
      skip_reason: skipReason,
    }
    const { data, error } = await admin
      .from("meta_capi_events")
      .insert({
        organization_id: lead.organization_id,
        lead_id: lead.id,
        event_name: step.eventName,
        ...event,
      })
      .select("*")
      .single()
    if (!error) {
      if (!skipReason) queued.push(data as CapiEventRow)
      continue
    }
    // 23505 = this lead already has this step: never send twice.
    if (error.code !== "23505") throw error
    if (skipReason) continue
    // Meta never got a skipped or expired step, so it may go out now that nothing stops it. The
    // status check is part of the update: of two saves at once, only one can pick it up.
    const { data: reopened, error: reopenError } = await admin
      .from("meta_capi_events")
      .update({ ...event, attempts: 0, last_error: null })
      .eq("lead_id", lead.id)
      .eq("event_name", step.eventName)
      .in("status", ["skipped", "expired"])
      .select("*")
      .maybeSingle()
    if (reopenError) throw reopenError
    if (reopened) queued.push(reopened as CapiEventRow)
  }
  if (queued.length === 0) return

  const context = await loadSendContext(admin, lead.organization_id, new Map())
  if (typeof context === "string") return
  for (const row of queued) {
    // The hourly job sends the rest, so a later step never overtakes an earlier one.
    if ((await sendQueuedCapiEvent(admin, row, context)) === "failed") return
  }
}

/** Fire-and-forget wrapper used from the lead save paths; never throws. */
export function queueLeadStageEventsAfterResponse(lead: LeadRow, previous: PreviousLead) {
  if (leadStepsToReport(lead, previous).length === 0) return
  runAfterResponse(() => queueLeadStageEvents(lead, previous))
}

export type CapiFlushResult = {
  sent: number
  failed: number
  expired: number
  switchedOff: number
  waiting: number
}

/** Retries events that are still pending or failed. Run by the hourly cron. */
export async function flushPendingCapiEvents(
  admin: SupabaseClient,
  options: { limit?: number; now?: number } = {}
): Promise<CapiFlushResult> {
  const now = options.now ?? Date.now()
  const result: CapiFlushResult = { sent: 0, failed: 0, expired: 0, switchedOff: 0, waiting: 0 }
  // Staging holds a copy of the clients' data. Its events must never reach Meta.
  if (!isLiveProductionApp()) return result

  // Anything older than Meta's 7 day limit can no longer be accepted.
  const cutoff = new Date(now - CAPI_MAX_EVENT_AGE_MS).toISOString()
  const { data: stale } = await admin
    .from("meta_capi_events")
    .update({ status: "expired" })
    .in("status", ["pending", "failed"])
    .lt("event_time", cutoff)
    .select("id")
  result.expired += stale?.length ?? 0

  const { data, error } = await admin
    .from("meta_capi_events")
    .select("*")
    .in("status", ["pending", "failed"])
    .lt("attempts", CAPI_MAX_ATTEMPTS)
    .order("event_time", { ascending: true })
    .limit(options.limit ?? 200)
  if (error) throw error

  const cache = new Map<string, SendContext | ContextError>()
  // After a failed step, the lead's later steps wait for the next run.
  const failedLeads = new Set<string>()
  for (const row of (data ?? []) as CapiEventRow[]) {
    if (failedLeads.has(row.lead_id)) {
      result.waiting += 1
      continue
    }
    const context = await loadSendContext(admin, row.organization_id, cache)
    if (context === "switched_off") {
      await admin
        .from("meta_capi_events")
        .update({ status: "skipped", skip_reason: "switched_off" })
        .eq("id", row.id)
      result.switchedOff += 1
      continue
    }
    if (typeof context === "string") {
      // No pixel or token right now: keep it and try again next hour.
      result.waiting += 1
      continue
    }
    const outcome = await sendQueuedCapiEvent(admin, row, context, now)
    if (outcome === "sent") result.sent += 1
    else if (outcome === "expired") result.expired += 1
    else if (outcome === "failed") {
      result.failed += 1
      failedLeads.add(row.lead_id)
    }
  }
  return result
}

export type CapiOverview = {
  counts: Record<CapiEventRow["status"], number>
  recent: Array<{
    id: string
    lead_name: string
    event_name: string
    status: CapiEventRow["status"]
    /** `old_error`: skipped as "not from Meta" although it was, before that was corrected. */
    skip_reason: string | null
    last_error: string | null
    value: number | null
    currency: string
    created_at: string
  }>
  /** Won leads from Meta that cannot be reported until a sales price is filled in. */
  missingPrice: Array<{ id: string; name: string; wonDate: string | null }>
}

const MATCH_COLUMNS = "legacy_id, source, email, phone, custom_fields, created_at"

/** Counts, the latest events and what is missing, for the client's Meta settings page. */
export async function getCapiOverview(
  admin: SupabaseClient,
  organizationId: string,
  limit = 20
): Promise<CapiOverview> {
  const statuses: CapiEventRow["status"][] = ["pending", "sent", "failed", "skipped", "expired"]
  const counts = { pending: 0, sent: 0, failed: 0, skipped: 0, expired: 0 }

  const [events, unpriced] = await Promise.all([
    admin
      .from("meta_capi_events")
      .select(`*, leads ( full_name, ${MATCH_COLUMNS} )`)
      .eq("organization_id", organizationId)
      .order("created_at", { ascending: false })
      .limit(limit),
    admin
      .from("leads")
      .select(`id, full_name, won_date, ${MATCH_COLUMNS}`)
      .eq("organization_id", organizationId)
      .eq("status", "won")
      .is("deleted_at", null)
      .or("sales_price.is.null,sales_price.lte.0")
      .order("won_date", { ascending: false }),
    ...statuses.map(async (status) => {
      const { count } = await admin
        .from("meta_capi_events")
        .select("id", { count: "exact", head: true })
        .eq("organization_id", organizationId)
        .eq("status", status)
      counts[status] = count ?? 0
    }),
  ])
  if (events.error) throw events.error
  if (unpriced.error) throw unpriced.error

  return {
    counts,
    recent: ((events.data ?? []) as Array<CapiEventRow & { leads: LeadRow | null }>).map(
      ({ leads: lead, ...row }) => ({
        id: row.id,
        lead_name: lead?.full_name ?? "",
        event_name: row.event_name,
        status: row.status,
        skip_reason:
          row.skip_reason === "not_from_meta" && lead && leadMatchKind(lead)
            ? "old_error"
            : row.skip_reason,
        last_error: row.last_error,
        value: row.value,
        currency: row.currency,
        created_at: row.created_at,
      })
    ),
    missingPrice: ((unpriced.data ?? []) as unknown as LeadRow[])
      .filter((lead) => leadMatchKind(lead) !== null)
      .map((lead) => ({ id: lead.id, name: lead.full_name, wonDate: lead.won_date })),
  }
}

/**
 * Checks the setup with the newest lead of each kind (Meta form and landing page). Meta also
 * counts events sent with a test code, so these use their own name and are never a Purchase.
 */
export async function sendCapiTestEvent(
  admin: SupabaseClient,
  organizationId: string,
  testEventCode: string
): Promise<{ ok: boolean; message: string }> {
  const row = await getMetaConfigRow(admin, organizationId)
  const pixelId = row?.meta_pixel_id?.trim() ?? ""
  if (!row || !pixelId) return { ok: false, message: "Choose a pixel first." }
  const token = resolveMarketingAccessTokenForConfig(row)
  if (!token) return { ok: false, message: "No Meta access token is configured." }

  const { data, error } = await admin
    .from("leads")
    .select(MATCH_COLUMNS)
    .eq("organization_id", organizationId)
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(300)
  if (error) throw error
  const matches = ((data ?? []) as unknown as LeadRow[]).flatMap((lead) => matchLead(lead) ?? [])
  const newest = (["lead_id", "click"] as const).flatMap(
    (kind) => matches.find((match) => match.kind === kind) ?? []
  )
  if (newest.length === 0) return { ok: false, message: "This client has no lead from a Meta ad yet." }

  const now = Date.now()
  const results: string[] = []
  // One request each, so one kind being refused does not hide the other.
  for (const match of newest) {
    const label = match.kind === "lead_id" ? "Meta form lead" : "Landing page lead"
    const event = buildLeadEvent({
      eventName: CAPI_TEST_EVENT_NAME,
      eventId: `test-${match.kind}-${now}`,
      eventTimeMs: now,
      match,
      value: 1,
    })
    const result = await postCapiEvents(pixelId, token, [event], { testEventCode })
    if (!result.ok) return { ok: false, message: `${label}: ${result.error ?? "Meta refused it."}` }
    results.push(label)
  }
  return {
    ok: true,
    message: `Meta accepted: ${results.join(", ")}. Look for "${CAPI_TEST_EVENT_NAME}" under Test events.`,
  }
}

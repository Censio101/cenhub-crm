import { createHash } from "node:crypto"

import type { LeadRow } from "@/lib/db/types"
import { isLiveProductionApp } from "@/lib/env/deploy-target"
import { GRAPH_VERSION } from "@/lib/meta/token"

/**
 * Meta Conversions API: tells Meta what happened to a lead that came from one of its ads, and what
 * it was worth. A lead from an Instant Form is matched by its Meta lead ID ("Conversion Leads").
 * A lead from a landing page has no such ID and is matched by the ad click, email and phone.
 * Payload rules: https://developers.facebook.com/docs/marketing-api/conversions-api/conversion-leads-integration/payload-specification/
 */

/**
 * Event name for a lead that just came in. Not "Lead": that is what a website's own pixel sends, and
 * this must not add to it.
 */
export const CAPI_NEW_EVENT_NAME = "New lead"
/** Meta counts test events too, so a test never uses the name of a real step. */
export const CAPI_TEST_EVENT_NAME = "CRM test"
/** Event name for a won lead (a standard event that carries a value). */
export const CAPI_WON_EVENT_NAME = "Purchase"
/** Event name for a lead that became qualified (a stage event without a value). */
export const CAPI_QUALIFIED_EVENT_NAME = "Qualified"
/** A qualified signal only helps Meta within about 28 days of the lead, so older leads are skipped. */
export const CAPI_QUALIFIED_MAX_LEAD_AGE_MS = 28 * 24 * 60 * 60 * 1000
/** Shown in Meta as the system the lead stages come from. */
export const CAPI_LEAD_EVENT_SOURCE = "Censio CRM"
export const CAPI_CURRENCY = "DKK"

/** Meta accepts events up to 7 days old; stop a little earlier so a retry never lands outside. */
export const CAPI_MAX_EVENT_AGE_MS = 7 * 24 * 60 * 60 * 1000 - 10 * 60 * 1000
/** Give up on an event after this many failed tries. */
export const CAPI_MAX_ATTEMPTS = 60

/** A Meta lead ID is a 15 to 17 digit number (the `leadgen_id` of the lead). */
export function isMetaLeadId(value: string | null | undefined): value is string {
  return typeof value === "string" && /^\d{15,17}$/.test(value.trim())
}

type MatchableLead = Pick<
  LeadRow,
  "legacy_id" | "source" | "email" | "phone" | "custom_fields" | "created_at"
>

/**
 * The Meta lead ID, whichever way the lead arrived: `legacy_id` holds it as is (Meta forms and most
 * Make webhooks) or as `hook:<webhook>:<id>` (sent as externalId). `meta_ad_id` is never used:
 * landing pages put the ID of the ad there. A landing page lead has no Meta lead ID at all.
 */
export function metaLeadIdFromLead(lead: Pick<LeadRow, "legacy_id" | "source">): string | null {
  if (lead.source === "landing") return null
  const id = lead.legacy_id?.trim().replace(/^hook:[^:]+:/, "")
  return isMetaLeadId(id) ? id : null
}

/** A custom field by key, also when the key got a number because it was taken (`fbclid_2`). */
function customText(fields: Record<string, unknown> | null, key: string): string {
  for (const [name, value] of Object.entries(fields ?? {})) {
    if (name.replace(/_\d+$/, "") === key && typeof value === "string" && value.trim()) {
      return value.trim()
    }
  }
  return ""
}

/** The ad click in Meta's `fbc` format, or null when the lead did not click a Meta link. */
function adClick(lead: MatchableLead): string | null {
  const fbc = customText(lead.custom_fields, "fbc")
  if (/^fb\.\d\.\d{10,}\.\S+$/.test(fbc)) return fbc
  const fbclid = customText(lead.custom_fields, "fbclid")
  if (!/^[\w-]{10,}$/.test(fbclid)) return null
  return `fb.1.${Date.parse(lead.created_at)}.${fbclid}`
}

/** Meta takes phone numbers as digits with a country code. Eight digits is a Danish number. */
export function normalizePhoneForMeta(value: string): string | null {
  const text = value.trim()
  const international = /^(\+|00)/.test(text)
  const digits = text.replace(/\D/g, "").replace(/^0+/, "")
  if (!international && digits.length === 8) return `45${digits}`
  return digits.length >= (international ? 8 : 10) && digits.length <= 15 ? digits : null
}

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex")

export type CapiUserData = {
  lead_id?: string
  fbc?: string
  fbp?: string
  em?: string[]
  ph?: string[]
}

export type LeadMatch = {
  kind: "lead_id" | "click"
  userData: CapiUserData
  /** The form submission the landing page already reported through its pixel. */
  original?: { event_name: "Lead"; event_time: number; event_id?: string }
}

/** Whether Meta can recognise the lead. Cheap: nothing is encrypted. */
export function leadMatchKind(lead: MatchableLead): LeadMatch["kind"] | null {
  if (metaLeadIdFromLead(lead)) return "lead_id"
  return adClick(lead) ? "click" : null
}

/** How Meta recognises this lead, or null when it did not come from a Meta ad. */
export function matchLead(lead: MatchableLead): LeadMatch | null {
  const leadId = metaLeadIdFromLead(lead)
  if (leadId) return { kind: "lead_id", userData: { lead_id: leadId } }

  const fbc = adClick(lead)
  if (!fbc) return null
  const fbp = customText(lead.custom_fields, "fbp")
  const email = lead.email?.trim().toLowerCase() ?? ""
  const phone = normalizePhoneForMeta(lead.phone ?? "")
  const eventId = /^hook:[^:]+:(.+)$/.exec(lead.legacy_id ?? "")?.[1]
  return {
    kind: "click",
    userData: {
      fbc,
      ...(/^fb\.\d\.\d+\.\S+$/.test(fbp) ? { fbp } : {}),
      ...(/^\S+@\S+\.\S+$/.test(email) ? { em: [sha256(email)] } : {}),
      ...(phone ? { ph: [sha256(phone)] } : {}),
    },
    original: {
      event_name: "Lead",
      event_time: Math.floor(Date.parse(lead.created_at) / 1000),
      ...(eventId ? { event_id: eventId } : {}),
    },
  }
}

export type CapiEvent = {
  event_name: string
  event_time: number
  event_id: string
  action_source: "system_generated"
  user_data: CapiUserData
  custom_data?: {
    event_source?: "crm"
    lead_event_source?: string
    value?: number
    currency?: string
  }
  original_event_data?: LeadMatch["original"]
}

/** One step of a lead. `lead_id` is sent as text so a 17 digit ID never loses digits. */
export function buildLeadEvent(input: {
  eventName: string
  eventId: string
  eventTimeMs: number
  match: LeadMatch
  /** Only a won lead has a value. */
  value?: number | null
  currency?: string
}): CapiEvent {
  const { match } = input
  const customData = {
    // Meta's CRM fields are only for Instant Form leads.
    ...(match.kind === "lead_id"
      ? { event_source: "crm" as const, lead_event_source: CAPI_LEAD_EVENT_SOURCE }
      : {}),
    ...(input.value != null
      ? { value: input.value, currency: input.currency ?? CAPI_CURRENCY }
      : {}),
  }
  return {
    event_name: input.eventName,
    event_time: Math.floor(input.eventTimeMs / 1000),
    event_id: input.eventId,
    action_source: "system_generated",
    user_data: match.userData,
    ...(Object.keys(customData).length > 0 ? { custom_data: customData } : {}),
    ...(match.original ? { original_event_data: match.original } : {}),
  }
}

/**
 * When the event counts as having happened. It must be after the lead was created (Meta discards
 * earlier events) and no older than 7 days when sent.
 */
export function resolveEventTime(input: {
  nowMs: number
  leadCreatedMs: number | null
}): number {
  const earliest = input.leadCreatedMs != null ? input.leadCreatedMs + 1000 : 0
  return Math.max(input.nowMs, earliest)
}

export function isEventExpired(eventTimeMs: number, nowMs: number): boolean {
  return nowMs - eventTimeMs > CAPI_MAX_EVENT_AGE_MS
}

export type CapiSendResult = {
  ok: boolean
  status: number
  body: unknown
  error: string | null
  /** True when retrying the same event cannot succeed (for example an invalid lead ID). */
  permanent: boolean
}

type MetaErrorBody = { error?: { message?: string; code?: number; error_subcode?: number } }

/** Invalid parameter (code 100) will not fix itself on retry; other errors may be temporary. */
export function isPermanentCapiError(body: unknown): boolean {
  const error = (body as MetaErrorBody | null)?.error
  return error?.code === 100
}

/**
 * Posts events to the client's pixel (dataset). With a `testEventCode` they also show under Test
 * events. Without one, nothing is sent from local or staging: they use a copy of client data.
 */
export async function postCapiEvents(
  pixelId: string,
  accessToken: string,
  events: CapiEvent[],
  options: { testEventCode?: string } = {}
): Promise<CapiSendResult> {
  const testEventCode = options.testEventCode?.trim()
  if (!testEventCode && !isLiveProductionApp()) {
    return {
      ok: false,
      status: 0,
      body: null,
      error: "Only the production app sends events to Meta",
      permanent: false,
    }
  }
  const url = `https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(pixelId.trim())}/events`
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        data: events,
        access_token: accessToken,
        ...(testEventCode ? { test_event_code: testEventCode } : {}),
      }),
    })
    const body = (await response.json().catch(() => ({}))) as MetaErrorBody & {
      events_received?: number
    }
    if (!response.ok || body.error) {
      return {
        ok: false,
        status: response.status,
        body,
        error: body.error?.message ?? `Meta answered ${response.status}`,
        permanent: isPermanentCapiError(body),
      }
    }
    return { ok: true, status: response.status, body, error: null, permanent: false }
  } catch (error) {
    return {
      ok: false,
      status: 0,
      body: null,
      error: error instanceof Error ? error.message : "Could not reach Meta",
      permanent: false,
    }
  }
}

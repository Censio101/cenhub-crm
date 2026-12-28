import type { SupabaseClient } from "@supabase/supabase-js"

import {
  DEFAULT_WELCOME_BODY,
  DEFAULT_WELCOME_SUBJECT,
  normalizeWelcomeBody,
  WELCOME_SUBJECT_MAX,
  type WelcomeNode,
} from "@/lib/email/lead-welcome-email"
import { isValidNotifyEmail } from "@/lib/onboarding/notify-emails"
import { parseUuidList } from "@/lib/services/types"

export type LeadWelcomeSettings = {
  enabled: boolean
  senderName: string
  replyTo: string
  subject: string
  body: WelcomeNode
  showLogo: boolean
  funnelIds: string[]
}

export type LeadWelcomeInputError =
  "sender_name" | "reply_to" | "subject" | "body" | "funnels" | "invalid"

type Client = { id: string; name: string; primary_contact_email?: string | null }

type Row = {
  enabled: boolean
  enabled_at: string | null
  sender_name: string | null
  reply_to: string | null
  subject: string | null
  body: unknown
  show_logo: boolean
  funnel_ids: string[]
}

const TABLE = "organization_lead_welcome_settings"

/** Safe inside a quoted email header name. */
function headerName(value: string): string {
  return value.replace(/["\\<>\r\n]/g, " ").replace(/\s+/g, " ").trim().slice(0, 100)
}

/** What the client gets until something else is saved: its own name and contact email. */
function clientDefaults(client: Client) {
  return {
    senderName: headerName(client.name),
    replyTo: client.primary_contact_email?.trim().toLowerCase() ?? "",
  }
}

async function loadRow(supabase: SupabaseClient, organizationId: string): Promise<Row | null> {
  const { data, error } = await supabase
    .from(TABLE)
    .select("enabled, enabled_at, sender_name, reply_to, subject, body, show_logo, funnel_ids")
    .eq("organization_id", organizationId)
    .maybeSingle()
  if (error) throw error
  return data as Row | null
}

function fromRow(row: Row | null, client: Client): LeadWelcomeSettings {
  const defaults = clientDefaults(client)
  return {
    enabled: row?.enabled ?? false,
    senderName: row?.sender_name || defaults.senderName,
    replyTo: row?.reply_to || defaults.replyTo,
    subject: row?.subject || DEFAULT_WELCOME_SUBJECT,
    body: normalizeWelcomeBody(row?.body) ?? DEFAULT_WELCOME_BODY,
    showLogo: row?.show_logo ?? true,
    funnelIds: row?.funnel_ids ?? [],
  }
}

export async function loadLeadWelcomeSettings(
  supabase: SupabaseClient,
  client: Client
): Promise<LeadWelcomeSettings> {
  return fromRow(await loadRow(supabase, client.id), client)
}

/** A cheap check for the webhook, before anything else is loaded. */
export async function isLeadWelcomeEnabled(
  supabase: SupabaseClient,
  organizationId: string
): Promise<boolean> {
  return (await loadRow(supabase, organizationId))?.enabled ?? false
}

/** Checks what an admin typed. The email can only be switched on when it is ready to send. */
export function parseLeadWelcomeInput(
  value: unknown,
  allowedFunnelIds: readonly string[]
): { ok: true; settings: LeadWelcomeSettings } | { ok: false; error: LeadWelcomeInputError } {
  const fail = (error: LeadWelcomeInputError) => ({ ok: false as const, error })
  if (!value || typeof value !== "object") return fail("invalid")
  const input = value as Record<string, unknown>
  const funnelIds = parseUuidList(input.funnelIds)
  if (typeof input.enabled !== "boolean" || typeof input.showLogo !== "boolean" || !funnelIds) {
    return fail("invalid")
  }

  const senderName = typeof input.senderName === "string" ? headerName(input.senderName) : ""
  if (!senderName) return fail("sender_name")

  const replyTo = typeof input.replyTo === "string" ? input.replyTo.trim().toLowerCase() : ""
  if (replyTo ? !isValidNotifyEmail(replyTo) : input.enabled) return fail("reply_to")

  const subject =
    typeof input.subject === "string" ? input.subject.replace(/\s+/g, " ").trim() : ""
  if (!subject || subject.length > WELCOME_SUBJECT_MAX) return fail("subject")

  const body = normalizeWelcomeBody(input.body)
  if (!body) return fail("body")

  const selected = funnelIds.filter((id) => allowedFunnelIds.includes(id))
  if (input.enabled && selected.length === 0) return fail("funnels")

  return {
    ok: true,
    settings: {
      enabled: input.enabled,
      senderName,
      replyTo,
      subject,
      body,
      showLogo: input.showLogo,
      funnelIds: selected,
    },
  }
}

export async function saveLeadWelcomeSettings(
  supabase: SupabaseClient,
  client: Client,
  settings: LeadWelcomeSettings
): Promise<LeadWelcomeSettings> {
  const current = await loadRow(supabase, client.id)
  const defaults = clientDefaults(client)
  const { data, error } = await supabase
    .from(TABLE)
    .upsert(
      {
        organization_id: client.id,
        enabled: settings.enabled,
        enabled_at:
          settings.enabled && !current?.enabled
            ? new Date().toISOString()
            : (current?.enabled_at ?? null),
        // Null keeps following the client's name and contact email when those change.
        sender_name: settings.senderName === defaults.senderName ? null : settings.senderName,
        reply_to: settings.replyTo === defaults.replyTo ? null : settings.replyTo || null,
        subject: settings.subject,
        body: settings.body,
        show_logo: settings.showLogo,
        funnel_ids: settings.funnelIds,
      },
      { onConflict: "organization_id" }
    )
    .select("enabled, enabled_at, sender_name, reply_to, subject, body, show_logo, funnel_ids")
    .single()
  if (error) throw error
  return fromRow(data as Row, client)
}

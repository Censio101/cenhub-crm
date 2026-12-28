import type { SupabaseClient } from "@supabase/supabase-js"

import type { LeadEmailKind, LeadNotifySkipReason } from "@/lib/db/lead-notify-deliveries-repository"
import { getLeadFunnelById } from "@/lib/db/lead-funnels-repository"
import { getLeadById } from "@/lib/db/leads-repository"
import { getOrganizationById } from "@/lib/db/organizations-repository"
import { notifyNewLeadFromFunnelWebhook } from "@/lib/leads/notify-new-lead"
import { sendLeadWelcomeEmail } from "@/lib/leads/send-lead-welcome"

export async function resendLeadNotificationEmail(
  supabase: SupabaseClient,
  organizationId: string,
  leadId: string,
  kind: LeadEmailKind = "client"
): Promise<{ ok: true } | { ok: false; error: string; skipReason?: LeadNotifySkipReason }> {
  const lead = await getLeadById(supabase, organizationId, leadId)
  if (!lead) return { ok: false, error: "Lead not found" }

  const funnelId = lead.leadFunnelId
  if (!funnelId) {
    return { ok: false, error: "This lead was not created from a webhook" }
  }

  const funnel = await getLeadFunnelById(supabase, funnelId)
  if (!funnel || funnel.organization_id !== organizationId) {
    return { ok: false, error: "Webhook not found for this lead" }
  }

  if (kind === "lead") {
    const result = await sendLeadWelcomeEmail(supabase, {
      organizationId,
      funnelId: funnel.id,
      funnelName: funnel.name,
      lead,
      resend: true,
    })
    if (result.status === "sent") return { ok: true }
    if (result.status === "failed") return { ok: false, error: result.error }
    const skipReason = result.status === "off" ? "notify_disabled" : result.reason
    return { ok: false, error: "The email was not sent", skipReason }
  }

  const org = await getOrganizationById(supabase, organizationId)
  if (!org) return { ok: false, error: "Organization not found" }

  await notifyNewLeadFromFunnelWebhook(supabase, {
    organizationId,
    primaryContactEmail: org.primary_contact_email ?? null,
    funnelId: funnel.id,
    funnelName: funnel.name,
    lead,
  })

  return { ok: true }
}

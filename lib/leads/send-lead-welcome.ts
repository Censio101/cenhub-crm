import type { SupabaseClient } from "@supabase/supabase-js"

import {
  recordLeadNotifyDelivery,
  type LeadNotifySkipReason,
} from "@/lib/db/lead-notify-deliveries-repository"
import { getOrganizationEmailSettings } from "@/lib/db/organization-email-settings-repository"
import { getOrganizationById } from "@/lib/db/organizations-repository"
import { resolveOrganizationServices } from "@/lib/db/services-repository"
import {
  cleanLeadText,
  renderWelcomeEmail,
  welcomeLogo,
  welcomeValues,
} from "@/lib/email/lead-welcome-email"
import { sendMailWithMailgunSettings, type SendMailResult } from "@/lib/email/mailgun"
import {
  resolveLeadNotifyMailgunSettings,
  type MailgunDeliverySettings,
} from "@/lib/email/mailgun-delivery-settings"
import type { Lead } from "@/lib/leads"
import {
  isLeadWelcomeEnabled,
  loadLeadWelcomeSettings,
  type LeadWelcomeSettings,
} from "@/lib/leads/lead-welcome-settings"
import { isValidNotifyEmail } from "@/lib/onboarding/notify-emails"
import { serviceName, type ClientService } from "@/lib/services/types"

type Organization = NonNullable<Awaited<ReturnType<typeof getOrganizationById>>>

export type LeadWelcomeResult =
  | { status: "sent" }
  | { status: "off" }
  | { status: "skipped"; reason: LeadNotifySkipReason }
  | { status: "failed"; error: string }

/** A stepped form is finished at its last step. Any other form is finished at once. */
export function isFormFinished(
  lead: Pick<Lead, "formStatus" | "formStepsDone">,
  formStepsTotal: number | null
): boolean {
  if (lead.formStatus === "partial") return false
  if (formStepsTotal === null || lead.formStepsDone == null) return true
  return lead.formStepsDone >= formStepsTotal
}

function leadServiceNames(lead: Lead, services: readonly ClientService[]): string[] {
  const known = (lead.serviceIds ?? []).flatMap((id) => {
    const service = services.find((entry) => entry.id === id)
    return service ? [serviceName(service, "da")] : []
  })
  if (known.length > 0) return known
  // Clients with services as free text: the label comes straight from the form.
  return (lead.serviceLabels ?? []).map((label) => cleanLeadText(label)).filter(Boolean)
}

/** Builds and sends one email. Shared by the webhook, Resend and the test send. */
export async function deliverLeadWelcome(input: {
  mailgun: MailgunDeliverySettings
  organization: Organization
  settings: LeadWelcomeSettings
  services: readonly ClientService[]
  lead: Lead
  to: string
  subjectPrefix?: string
}): Promise<SendMailResult> {
  const { mailgun, organization, settings, lead } = input
  const message = renderWelcomeEmail({
    subject: settings.subject,
    body: settings.body,
    values: welcomeValues({
      fullName: lead.fullName,
      services: leadServiceNames(lead, input.services),
      companyName: organization.name,
    }),
    logo: settings.showLogo ? welcomeLogo(organization) : null,
  })
  return sendMailWithMailgunSettings(
    // The lead sees the client's name. Quoted, so a comma in it does not split the address.
    { ...mailgun, mailFromName: `"${settings.senderName}"` },
    {
      to: input.to,
      subject: `${input.subjectPrefix ?? ""}${message.subject}`,
      html: message.html,
      text: message.text,
      replyTo: settings.replyTo || undefined,
    }
  )
}

/**
 * Sends the welcome email to a lead that came in through a webhook. Never throws: a failed email
 * must not affect the lead. Nothing is written to the history while the email is switched off.
 */
export async function sendLeadWelcomeEmail(
  supabase: SupabaseClient,
  input: {
    organizationId: string
    funnelId: string
    funnelName: string
    lead: Lead
    /** An admin pressed Resend: skips the once-per-lead, 24-hour and webhook checks. */
    resend?: boolean
  }
): Promise<LeadWelcomeResult> {
  const { organizationId, lead } = input
  const to = lead.email?.trim().toLowerCase() ?? ""
  const history = {
    kind: "lead" as const,
    organizationId,
    leadId: lead.id,
    funnelId: input.funnelId,
    funnelName: input.funnelName,
    leadName: lead.fullName,
    recipients: to ? [to] : [],
  }
  const skip = async (reason: LeadNotifySkipReason): Promise<LeadWelcomeResult> => {
    await recordLeadNotifyDelivery(supabase, { ...history, status: "skipped", skipReason: reason })
    return { status: "skipped", reason }
  }

  let enabled = false
  try {
    enabled = await isLeadWelcomeEnabled(supabase, organizationId)
    if (!enabled) return { status: "off" }

    const organization = await getOrganizationById(supabase, organizationId)
    if (!organization) return { status: "off" }
    const [settings, mailSettings, services] = await Promise.all([
      loadLeadWelcomeSettings(supabase, organization),
      getOrganizationEmailSettings(supabase, organizationId),
      resolveOrganizationServices(supabase, organizationId),
    ])

    if (!input.resend && !settings.funnelIds.includes(input.funnelId)) {
      return await skip("funnel_not_selected")
    }
    if (!isValidNotifyEmail(to)) return await skip("invalid_email")
    const mailgun = await resolveLeadNotifyMailgunSettings(supabase, mailSettings)
    if (!mailgun) return await skip("mailgun_missing")

    if (input.resend) {
      // Counts as the lead's one email, so a form step that arrives later does not send another.
      const { error } = await supabase
        .from("lead_welcome_sends")
        .upsert(
          { lead_id: lead.id, organization_id: organizationId, email: to },
          { onConflict: "lead_id", ignoreDuplicates: true }
        )
      if (error) throw error
    } else {
      const { data: claim, error } = await supabase.rpc("claim_lead_welcome_send", {
        p_organization_id: organizationId,
        p_lead_id: lead.id,
        p_email: to,
      })
      if (error) throw error
      if (claim !== "claimed") return await skip(claim as LeadNotifySkipReason)
    }

    const sent = await deliverLeadWelcome({ mailgun, organization, settings, services, lead, to })
    if (sent.blocked) return await skip("outbound_blocked")
    await recordLeadNotifyDelivery(supabase, {
      ...history,
      status: "sent",
      mailgunMessageId: sent.messageId,
    })
    return { status: "sent" }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Send failed"
    console.error("lead welcome email failed", input.funnelId, error)
    if (enabled) {
      await recordLeadNotifyDelivery(supabase, { ...history, status: "failed", errorMessage: message })
    }
    return { status: "failed", error: message }
  }
}

import type { WorkspaceIntegrationsPublic } from "@/lib/admin/workspace-integrations"
import { inviteExpiryPhrase } from "@/lib/auth/danish-business-time"
import { renderBrandedMessage } from "@/lib/email/branded-message"
import { sendMailWithIntegrations } from "@/lib/email/mailgun"

type InviteReminderEmailInput = {
  to: string
  actionLink: string
  fullName?: string | null
  expiresAt?: string | null
}

export async function sendInviteReminderEmail(
  settings: WorkspaceIntegrationsPublic,
  input: InviteReminderEmailInput
): Promise<void> {
  const greeting = input.fullName?.trim() ? `Hej ${input.fullName.trim()}` : "Hej"
  const expiresAt = input.expiresAt ? Date.parse(input.expiresAt) : Number.NaN
  const when = Number.isFinite(expiresAt)
    ? inviteExpiryPhrase(new Date(), new Date(expiresAt))
    : "om 24 timer"
  const subject = `Påmindelse: Din invitation udløber ${when}`
  const message = renderBrandedMessage({
    subject,
    preheader: `Du er inviteret til Cenhub CRM. Invitationen udløber ${when}.`,
    headline: `Din invitation udløber ${when}`,
    greeting,
    intro:
      `Du er inviteret til Cenhub CRM, men har endnu ikke accepteret invitationen.\nInvitationen udløber ${when}. Klik herunder for at vælge din adgangskode.`,
    buttonLabel: "Acceptér invitation",
    actionLink: input.actionLink,
    siteUrl: settings.siteUrl,
    replyTo: settings.mailFrom,
  })

  await sendMailWithIntegrations(settings, {
    to: input.to,
    subject,
    html: message.html,
    text: message.text,
    replyTo: settings.mailFrom,
  })
}

import type { WorkspaceIntegrationsPublic } from "@/lib/admin/workspace-integrations"
import { renderBrandedMessage } from "@/lib/email/branded-message"
import { sendMailWithIntegrations } from "@/lib/email/mailgun"

type InviteReminderEmailInput = {
  to: string
  actionLink: string
  fullName?: string | null
}

export async function sendInviteReminderEmail(
  settings: WorkspaceIntegrationsPublic,
  input: InviteReminderEmailInput
): Promise<void> {
  const greeting = input.fullName?.trim() ? `Hej ${input.fullName.trim()}` : "Hej"
  const subject = "Påmindelse: Din invitation udløber om 24 timer"
  const message = renderBrandedMessage({
    subject,
    preheader: "Du er inviteret til Cenhub CRM. Invitationen udløber om 24 timer.",
    headline: "Din invitation udløber om 24 timer",
    greeting,
    intro:
      "Du er inviteret til Cenhub CRM, men har endnu ikke accepteret invitationen.\nInvitationen udløber om 24 timer. Klik herunder for at vælge din adgangskode.",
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

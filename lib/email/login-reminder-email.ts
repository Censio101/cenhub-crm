import type { WorkspaceIntegrationsPublic } from "@/lib/admin/workspace-integrations"
import { renderBrandedMessage } from "@/lib/email/branded-message"
import { sendMailWithIntegrations } from "@/lib/email/mailgun"

type LoginReminderEmailInput = {
  to: string
  fullName?: string | null
}

export async function sendLoginReminderEmail(
  settings: WorkspaceIntegrationsPublic,
  input: LoginReminderEmailInput
): Promise<void> {
  const greeting = input.fullName?.trim() ? `Hej ${input.fullName.trim()}` : "Hej"
  const subject = "Påmindelse: Log ind på Cenhub CRM"
  const message = renderBrandedMessage({
    subject,
    preheader: "Dit login til Cenhub CRM er klar. Du har endnu ikke brugt det.",
    headline: "Dit login venter",
    greeting,
    intro:
      "Vi har oprettet et login til dig i Cenhub CRM. Du har endnu ikke logget ind.\nBrug den e-mail og adgangskode, du har fået, så er du i gang.",
    buttonLabel: "Log ind",
    actionLink: settings.loginUrl,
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

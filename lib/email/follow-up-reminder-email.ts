import type { WorkspaceIntegrationsPublic } from "@/lib/admin/workspace-integrations"
import { renderBrandedMessage } from "@/lib/email/branded-message"
import { sendMailWithIntegrations } from "@/lib/email/mailgun"
import type { OverdueLead } from "@/lib/follow-up/overdue-leads"
import { formatDuration, timeInStatusMs, type FollowUpClock } from "@/lib/follow-up/rules"
import { translate } from "@/lib/i18n"
import type { Locale } from "@/lib/i18n/types"
import { leadStatusLabelKey } from "@/lib/lead-sheet/lead-labels"

const LEADS_SHOWN = 10

const TEXT: Record<
  Locale,
  {
    subject: (count: number) => string
    greeting: string
    intro: string
    more: (count: number) => string
    button: string
  }
> = {
  da: {
    subject: (count) => (count === 1 ? "1 lead venter på jer" : `${count} leads venter på jer`),
    greeting: "Hej",
    intro: "De har ventet længere end jeres grænse. Den, der har ventet længst over grænsen, står øverst.",
    more: (count) => `og ${count} mere`,
    button: "Se leads",
  },
  en: {
    subject: (count) => (count === 1 ? "1 lead is waiting for you" : `${count} leads are waiting for you`),
    greeting: "Hi",
    intro: "They have waited longer than your limit. The one furthest over the limit is at the top.",
    more: (count) => `and ${count} more`,
    button: "See the leads",
  },
}

export type FollowUpReminder = {
  to: string
  locale: Locale
  /** All overdue leads, most over the limit first. */
  leads: readonly OverdueLead[]
  clock: FollowUpClock
  now: number
}

/** Name, status and time only: no phone numbers, emails or notes. */
export function renderFollowUpReminder(
  settings: Pick<WorkspaceIntegrationsPublic, "siteUrl" | "mailFrom">,
  { locale, leads, clock, now }: Omit<FollowUpReminder, "to">
): { subject: string; html: string; text: string } {
  const text = TEXT[locale]
  const subject = text.subject(leads.length)
  const rows = leads.slice(0, LEADS_SHOWN).map((lead) => ({
    title: lead.fullName || translate(locale, "followUpUnnamedLead"),
    detail: `${translate(locale, leadStatusLabelKey(lead.status))}, ${formatDuration(
      timeInStatusMs(lead, clock, now) ?? 0,
      locale
    )}`,
  }))
  const hidden = leads.length - rows.length
  return {
    subject,
    ...renderBrandedMessage({
      subject,
      preheader: text.intro,
      headline: subject,
      greeting: text.greeting,
      intro: text.intro,
      rows,
      footer: hidden > 0 ? text.more(hidden) : undefined,
      buttonLabel: text.button,
      actionLink: `${settings.siteUrl.replace(/\/$/, "")}/leads?overdue=1`,
      siteUrl: settings.siteUrl,
      replyTo: settings.mailFrom,
      locale,
    }),
  }
}

export async function sendFollowUpReminderEmail(
  settings: WorkspaceIntegrationsPublic,
  reminder: FollowUpReminder
): Promise<void> {
  const message = renderFollowUpReminder(settings, reminder)
  await sendMailWithIntegrations(settings, {
    to: reminder.to,
    ...message,
    replyTo: settings.mailFrom,
  })
}

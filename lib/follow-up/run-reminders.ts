import type { SupabaseClient } from "@supabase/supabase-js"

import { loadWorkspaceIntegrations } from "@/lib/admin/workspace-integrations"
import { sendFollowUpReminderEmail } from "@/lib/email/follow-up-reminder-email"
import { shouldBlockOutboundEmail } from "@/lib/env/deploy-target"
import { danishWorkday } from "@/lib/follow-up/danish-workdays"
import { listOverdueLeads } from "@/lib/follow-up/overdue-leads"
import { loadFollowUpSettings } from "@/lib/follow-up/settings-store"
import { isLocale } from "@/lib/i18n"
import type { Locale } from "@/lib/i18n/types"

/** If a run is missed, the next ones still send within this many hours of the chosen time. */
const CATCH_UP_HOURS = 3

export type ReminderRunResult = {
  /** Clients that got their email in this run. */
  sent: number
  nothingDue: number
  /** Already handled earlier the same day. */
  skipped: number
  errors: number
}

type Outcome = "sent" | "nothing_due" | "failed"

/** Each person reads the email in their own CRM language; other addresses get Danish. */
async function recipientLocales(
  admin: SupabaseClient,
  recipients: readonly string[]
): Promise<Map<string, Locale>> {
  const { data, error } = await admin
    .from("profiles")
    .select("email, preferred_locale")
    .in("email", [...recipients])
  if (error) throw error
  const locales = new Map<string, Locale>()
  for (const row of (data ?? []) as { email: string | null; preferred_locale: string | null }[]) {
    if (row.email && row.preferred_locale && isLocale(row.preferred_locale)) {
      locales.set(row.email.toLowerCase(), row.preferred_locale)
    }
  }
  return locales
}

/** One email per client per workday, with all overdue leads. Safe to run as often as you like. */
export async function runFollowUpReminders(
  admin: SupabaseClient,
  options: { now?: Date; send?: typeof sendFollowUpReminderEmail } = {}
): Promise<ReminderRunResult> {
  const now = options.now ?? new Date()
  const send = options.send ?? sendFollowUpReminderEmail
  const result: ReminderRunResult = { sent: 0, nothingDue: 0, skipped: 0, errors: 0 }

  const mail = await loadWorkspaceIntegrations(admin)
  if (!options.send && (!mail.mailConfigured || shouldBlockOutboundEmail())) return result
  const today = danishWorkday(now)
  if (!today.isWorkday) return result

  const { data: due, error } = await admin
    .from("client_followup_settings")
    .select("organization_id")
    .eq("show_time_in_status", true)
    .eq("reminder_enabled", true)
    .lte("reminder_hour", today.hour)
    .gt("reminder_hour", today.hour - CATCH_UP_HOURS)
  if (error) throw error

  for (const { organization_id: organizationId } of (due ?? []) as { organization_id: string }[]) {
    const log = { organization_id: organizationId, sent_on: today.date }
    const finish = async (status: Outcome, leads = 0, recipients = 0) => {
      const { error: logError } = await admin
        .from("followup_reminder_log")
        .update({ status, lead_count: leads, recipient_count: recipients })
        .match(log)
      if (logError) console.error("[follow-up-reminders] log", organizationId, logError.message)
    }

    // The primary key lets exactly one run through per client and day.
    const { error: claimError } = await admin.from("followup_reminder_log").insert(log)
    if (claimError) {
      if (claimError.code === "23505") result.skipped += 1
      else {
        console.error("[follow-up-reminders] claim", organizationId, claimError.message)
        result.errors += 1
      }
      continue
    }

    try {
      // Read again right before sending: it may have been switched off since the list was read.
      const settings = await loadFollowUpSettings(admin, organizationId)
      const on =
        settings.showTimeInStatus &&
        settings.reminderEnabled &&
        settings.reminderRecipients.length > 0
      const leads = on
        ? await listOverdueLeads(admin, organizationId, settings, now.getTime())
        : []
      if (leads.length === 0) {
        await finish("nothing_due")
        result.nothingDue += 1
        continue
      }

      const locales = await recipientLocales(admin, settings.reminderRecipients)
      let delivered = 0
      for (const to of settings.reminderRecipients) {
        try {
          await send(mail, {
            to,
            locale: locales.get(to) ?? "da",
            leads,
            clock: settings,
            now: now.getTime(),
          })
          delivered += 1
        } catch (sendError) {
          // One bad address must not stop the others. Not retried: it could arrive twice.
          console.error("[follow-up-reminders] send", organizationId, sendError)
          result.errors += 1
        }
      }
      await finish(delivered > 0 ? "sent" : "failed", leads.length, delivered)
      if (delivered > 0) result.sent += 1
    } catch (runError) {
      console.error("[follow-up-reminders]", organizationId, runError)
      result.errors += 1
      await finish("failed")
    }
  }

  return result
}

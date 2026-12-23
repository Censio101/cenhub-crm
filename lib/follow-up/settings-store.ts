import type { SupabaseClient } from "@supabase/supabase-js"

import { DEFAULT_LIMITS, LIMIT_KEYS } from "@/lib/follow-up/rules"
import {
  parseStoredLimits,
  type FollowUpSettings,
  type FollowUpSettingsInput,
} from "@/lib/follow-up/settings"

type SettingsRow = {
  organization_id: string
  show_time_in_status: boolean
  show_followup_page: boolean
  reminder_enabled: boolean
  reminder_recipients: string[] | null
  reminder_hour: number
  limits: unknown
  counting_from: string | null
}

const COLUMNS =
  "organization_id, show_time_in_status, show_followup_page, reminder_enabled, reminder_recipients, reminder_hour, limits, counting_from"

function fromRow(row: SettingsRow | null): FollowUpSettings {
  return {
    showTimeInStatus: row?.show_time_in_status ?? false,
    showFollowUpPage: row?.show_followup_page ?? false,
    reminderEnabled: row?.reminder_enabled ?? false,
    reminderRecipients: row?.reminder_recipients ?? [],
    reminderHour: row?.reminder_hour ?? 8,
    limits: parseStoredLimits(row?.limits),
    countingFrom: row?.counting_from ?? null,
  }
}

/** Needs the service role: clients have no access to this table. */
export async function loadFollowUpSettings(
  admin: SupabaseClient,
  organizationId: string
): Promise<FollowUpSettings> {
  const { data, error } = await admin
    .from("client_followup_settings")
    .select(COLUMNS)
    .eq("organization_id", organizationId)
    .maybeSingle()
  if (error) throw error
  return fromRow(data as SettingsRow | null)
}

export async function saveFollowUpSettings(
  admin: SupabaseClient,
  organizationId: string,
  input: FollowUpSettingsInput
): Promise<FollowUpSettings> {
  const current = await loadFollowUpSettings(admin, organizationId)
  const turnedOn = input.showTimeInStatus && !current.showTimeInStatus
  // Unchanged defaults stay empty, so the defaults keep one home in the code.
  const usesDefaults = LIMIT_KEYS.every((key) => input.limits[key] === DEFAULT_LIMITS[key])

  const { data, error } = await admin
    .from("client_followup_settings")
    .upsert({
      organization_id: organizationId,
      show_time_in_status: input.showTimeInStatus,
      show_followup_page: input.showFollowUpPage,
      reminder_enabled: input.reminderEnabled,
      reminder_recipients: input.reminderRecipients,
      reminder_hour: input.reminderHour,
      limits: usesDefaults ? null : input.limits,
      // Old leads start counting when it is switched on, so the sheet does not open full of red.
      counting_from: turnedOn ? new Date().toISOString() : current.countingFrom,
      updated_at: new Date().toISOString(),
    })
    .select(COLUMNS)
    .single()
  if (error) throw error
  return fromRow(data as SettingsRow)
}

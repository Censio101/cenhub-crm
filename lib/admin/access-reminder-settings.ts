import type { SupabaseClient } from "@supabase/supabase-js"

import { getWorkspaceIntegrationsRow } from "@/lib/admin/workspace-integrations"

const MS_PER_DAY = 24 * 60 * 60 * 1000

export const DEFAULT_LOGIN_REMINDER_DAYS = 2
export const DEFAULT_INVITE_REMINDER_DAYS = 1
export const DEFAULT_INVITE_LIFETIME_DAYS = 2

export type AccessReminderSettings = {
  enabled: boolean
  loginReminderDays: number
  inviteReminderDays: number
  inviteLifetimeDays: number
  eligibleAfter: string
}

export type AccessReminderPolicy = AccessReminderSettings & {
  loginReminderAfterMs: number
  inviteReminderAfterMs: number
  inviteLifetimeMs: number
  eligibleAfterMs: number
}

export type AccessReminderSettingsInput = {
  enabled?: boolean
  loginReminderDays?: number
  inviteReminderDays?: number
  inviteLifetimeDays?: number
}

export type AccessReminderSettingsRow = {
  access_reminders_enabled?: boolean | null
  login_reminder_days?: number | null
  invite_reminder_days?: number | null
  invite_lifetime_days?: number | null
  access_reminders_eligible_after?: string | null
}

function dayMs(days: number): number {
  return days * MS_PER_DAY
}

export function toAccessReminderPolicy(settings: AccessReminderSettings): AccessReminderPolicy {
  return {
    ...settings,
    loginReminderAfterMs: dayMs(settings.loginReminderDays),
    inviteReminderAfterMs: dayMs(settings.inviteReminderDays),
    inviteLifetimeMs: dayMs(settings.inviteLifetimeDays),
    eligibleAfterMs: Date.parse(settings.eligibleAfter),
  }
}

export function accessReminderSettingsFromRow(
  row: AccessReminderSettingsRow | null | undefined
): AccessReminderSettings {
  const eligibleAfter =
    typeof row?.access_reminders_eligible_after === "string" &&
    row.access_reminders_eligible_after.trim()
      ? row.access_reminders_eligible_after
      : new Date().toISOString()

  return {
    enabled: row?.access_reminders_enabled !== false,
    loginReminderDays: row?.login_reminder_days ?? DEFAULT_LOGIN_REMINDER_DAYS,
    inviteReminderDays: row?.invite_reminder_days ?? DEFAULT_INVITE_REMINDER_DAYS,
    inviteLifetimeDays: row?.invite_lifetime_days ?? DEFAULT_INVITE_LIFETIME_DAYS,
    eligibleAfter,
  }
}

export async function loadAccessReminderSettings(
  supabase: SupabaseClient
): Promise<AccessReminderSettings> {
  const row = await getWorkspaceIntegrationsRow(supabase)
  return accessReminderSettingsFromRow(row)
}

export async function loadAccessReminderPolicy(
  supabase: SupabaseClient
): Promise<AccessReminderPolicy> {
  return toAccessReminderPolicy(await loadAccessReminderSettings(supabase))
}

export function validateAccessReminderDayCounts(input: {
  loginReminderDays: number
  inviteReminderDays: number
  inviteLifetimeDays: number
}): string | null {
  if (!Number.isInteger(input.loginReminderDays) || input.loginReminderDays < 1) {
    return "Login reminder days must be at least 1"
  }
  if (!Number.isInteger(input.inviteReminderDays) || input.inviteReminderDays < 1) {
    return "Invitation reminder days must be at least 1"
  }
  if (!Number.isInteger(input.inviteLifetimeDays) || input.inviteLifetimeDays < 2) {
    return "Invitation lifetime must be at least 2 days"
  }
  if (input.inviteReminderDays >= input.inviteLifetimeDays) {
    return "Invitation reminder must be sent before the link expires"
  }
  return null
}

export async function saveAccessReminderSettings(
  supabase: SupabaseClient,
  input: AccessReminderSettingsInput
): Promise<AccessReminderSettings> {
  const current = await loadAccessReminderSettings(supabase)

  const loginReminderDays = input.loginReminderDays ?? current.loginReminderDays
  const inviteReminderDays = input.inviteReminderDays ?? current.inviteReminderDays
  const inviteLifetimeDays = input.inviteLifetimeDays ?? current.inviteLifetimeDays
  const enabled = input.enabled ?? current.enabled

  const validationError = validateAccessReminderDayCounts({
    loginReminderDays,
    inviteReminderDays,
    inviteLifetimeDays,
  })
  if (validationError) throw new Error(validationError)

  const { error } = await supabase
    .from("censio_workspace_settings")
    .update({
      access_reminders_enabled: enabled,
      login_reminder_days: loginReminderDays,
      invite_reminder_days: inviteReminderDays,
      invite_lifetime_days: inviteLifetimeDays,
      updated_at: new Date().toISOString(),
    })
    .eq("id", "default")

  if (error) throw error
  return loadAccessReminderSettings(supabase)
}
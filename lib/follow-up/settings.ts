import {
  DEFAULT_LIMITS,
  LIMIT_KEYS,
  type FollowUpClock,
  type FollowUpLimits,
} from "@/lib/follow-up/rules"

/** What the client's own pages need to know. Null in the session when time in status is off. */
export type ClientFollowUp = FollowUpClock & { showPage: boolean }

/** What a Censio admin edits. */
export type FollowUpSettingsInput = {
  showTimeInStatus: boolean
  showFollowUpPage: boolean
  reminderEnabled: boolean
  reminderRecipients: string[]
  /** Whole hour, Danish time. */
  reminderHour: number
  limits: FollowUpLimits
}

export type FollowUpSettings = FollowUpSettingsInput & { countingFrom: string | null }

export const MAX_LIMIT_HOURS = 999 * 24
export const MAX_REMINDER_RECIPIENTS = 10

const EMAIL = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/

export function isValidLimit(value: unknown): value is number | null {
  return (
    value === null ||
    (typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= MAX_LIMIT_HOURS)
  )
}

/** Addresses typed with commas, semicolons, spaces or new lines between them. */
export function splitRecipients(text: string): string[] {
  const seen = new Set<string>()
  for (const part of text.split(/[\s,;]+/)) {
    const email = part.trim().toLowerCase()
    if (email) seen.add(email)
  }
  return [...seen]
}

export function areRecipientsValid(recipients: readonly string[]): boolean {
  return (
    recipients.length <= MAX_REMINDER_RECIPIENTS &&
    recipients.every((email) => email.length <= 254 && EMAIL.test(email))
  )
}

/** Stored limits. A missing or damaged value falls back to the default for that status. */
export function parseStoredLimits(value: unknown): FollowUpLimits {
  const stored = value && typeof value === "object" ? (value as Record<string, unknown>) : {}
  const limits = { ...DEFAULT_LIMITS }
  for (const key of LIMIT_KEYS) {
    if (key in stored && isValidLimit(stored[key])) limits[key] = stored[key]
  }
  return limits
}

export type FollowUpSettingsError = "invalid_settings" | "invalid_limit" | "invalid_recipients"

export function parseFollowUpSettingsInput(
  body: unknown
): { ok: true; value: FollowUpSettingsInput } | { ok: false; error: FollowUpSettingsError } {
  if (!body || typeof body !== "object") return { ok: false, error: "invalid_settings" }
  const input = body as Record<string, unknown>

  const { showTimeInStatus, showFollowUpPage, reminderEnabled, reminderHour } = input
  if (
    typeof showTimeInStatus !== "boolean" ||
    typeof showFollowUpPage !== "boolean" ||
    typeof reminderEnabled !== "boolean" ||
    typeof reminderHour !== "number" ||
    !Number.isInteger(reminderHour) ||
    reminderHour < 0 ||
    reminderHour > 23
  ) {
    return { ok: false, error: "invalid_settings" }
  }

  const rawLimits = input.limits
  if (!rawLimits || typeof rawLimits !== "object") return { ok: false, error: "invalid_limit" }
  const limits = { ...DEFAULT_LIMITS }
  for (const key of LIMIT_KEYS) {
    const value = (rawLimits as Record<string, unknown>)[key]
    if (!isValidLimit(value)) return { ok: false, error: "invalid_limit" }
    limits[key] = value
  }

  if (
    !Array.isArray(input.reminderRecipients) ||
    input.reminderRecipients.some((item) => typeof item !== "string")
  ) {
    return { ok: false, error: "invalid_recipients" }
  }
  const reminderRecipients = splitRecipients((input.reminderRecipients as string[]).join(","))
  const remindersOn = showTimeInStatus && reminderEnabled
  if (
    !areRecipientsValid(reminderRecipients) ||
    (remindersOn && reminderRecipients.length === 0)
  ) {
    return { ok: false, error: "invalid_recipients" }
  }

  return {
    ok: true,
    value: {
      showTimeInStatus,
      showFollowUpPage,
      reminderEnabled,
      reminderRecipients,
      reminderHour,
      limits,
    },
  }
}

/** The page and the reminders need time in status; their own choice is kept while it is off. */
export function clientFollowUp(settings: FollowUpSettings): ClientFollowUp | null {
  if (!settings.showTimeInStatus) return null
  return {
    limits: settings.limits,
    countingFrom: settings.countingFrom,
    showPage: settings.showFollowUpPage,
  }
}

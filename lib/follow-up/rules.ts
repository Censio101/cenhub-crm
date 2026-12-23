import type { Locale } from "@/lib/i18n/types"
import type { LeadStatusId } from "@/lib/leads"

/**
 * Every rule about time in status. The lead sheet, the Follow-up page and the reminder email all
 * use this file, so their overdue numbers are always the same.
 */

const MINUTE_MS = 60_000
export const HOUR_MS = 60 * MINUTE_MS

/** Statuses that share a limit are set together: Call 1 to Call 5 are one row in the settings. */
export const LIMIT_KEYS = [
  "new_waiting_call",
  "calls",
  "client_waiting_on_us",
  "waiting_on_client",
  "awaiting_proposal",
  "proposal_sent",
] as const

export type LimitKey = (typeof LIMIT_KEYS)[number]

/** Hours per limit. Null means that status is never overdue. */
export type FollowUpLimits = Record<LimitKey, number | null>

/** The only place the default limits are written. */
export const DEFAULT_LIMITS: Readonly<FollowUpLimits> = {
  new_waiting_call: 24,
  calls: 48,
  client_waiting_on_us: 24,
  waiting_on_client: 7 * 24,
  awaiting_proposal: 3 * 24,
  proposal_sent: 5 * 24,
}

/** Null for closed statuses: Won, Lost and Not qualified have no timer. */
export function limitKeyForStatus(status: LeadStatusId): LimitKey | null {
  switch (status) {
    case "won":
    case "lost":
    case "not_qualified":
      return null
    case "call_1":
    case "call_2":
    case "call_3":
    case "call_4":
    case "call_5":
      return "calls"
    default:
      return status
  }
}

export function isClosedStatus(status: LeadStatusId): boolean {
  return limitKeyForStatus(status) === null
}

export function limitHours(status: LeadStatusId, limits: FollowUpLimits): number | null {
  const key = limitKeyForStatus(status)
  return key ? limits[key] : null
}

export type FollowUpClock = {
  limits: FollowUpLimits
  /** When time in status was switched on. Older leads start counting from here. */
  countingFrom: string | null
}

export type TimedLead = {
  status: LeadStatusId
  statusChangedAt?: string | null
}

/** When the clock for the current status started, or null for a closed or untracked lead. */
export function clockStart(lead: TimedLead, clock: FollowUpClock): number | null {
  if (isClosedStatus(lead.status) || !lead.statusChangedAt) return null
  const changed = Date.parse(lead.statusChangedAt)
  if (Number.isNaN(changed)) return null
  const from = clock.countingFrom ? Date.parse(clock.countingFrom) : Number.NaN
  return Number.isNaN(from) ? changed : Math.max(changed, from)
}

export function timeInStatusMs(lead: TimedLead, clock: FollowUpClock, now: number): number | null {
  const start = clockStart(lead, clock)
  return start === null ? null : Math.max(0, now - start)
}

/** The moment the lead reaches its limit. Infinity when it can never be overdue. */
function deadline(lead: TimedLead, clock: FollowUpClock): number {
  const start = clockStart(lead, clock)
  const hours = limitHours(lead.status, clock.limits)
  return start === null || hours === null ? Number.POSITIVE_INFINITY : start + hours * HOUR_MS
}

/** Past the limit, not at it: a new lead is fine at exactly 24 hours and overdue after that. */
export function isOverdue(lead: TimedLead, clock: FollowUpClock, now: number): boolean {
  return now > deadline(lead, clock)
}

/** Most time over the limit first, then leads that are not due yet, closed leads last. */
export function compareMostOverdueFirst(a: TimedLead, b: TimedLead, clock: FollowUpClock): number {
  const closed = Number(isClosedStatus(a.status)) - Number(isClosedStatus(b.status))
  if (closed !== 0) return closed
  const first = deadline(a, clock)
  const second = deadline(b, clock)
  return first === second ? 0 : first < second ? -1 : 1
}

const UNITS: Record<Locale, { minute: string; hour: string; day: string }> = {
  en: { minute: "m", hour: "h", day: "d" },
  // Danish puts a space before the unit. It must not break onto a new line.
  da: { minute: "\u00a0min", hour: "\u00a0t", day: "\u00a0d" },
}

/**
 * `35m`, `32h`, then `5d` (short, in the pill) or `5d 4h` (long). Always rounded down, so a time
 * never looks longer than it is.
 */
export function formatDuration(ms: number, locale: Locale, style: "short" | "long" = "long"): string {
  const unit = UNITS[locale]
  const minutes = Math.floor(Math.max(0, ms) / MINUTE_MS)
  if (minutes < 60) return `${minutes}${unit.minute}`
  const hours = Math.floor(minutes / 60)
  if (hours < 48) return `${hours}${unit.hour}`
  const days = Math.floor(hours / 24)
  const rest = hours % 24
  return style === "short" || rest === 0
    ? `${days}${unit.day}`
    : `${days}${unit.day}\u00a0${rest}${unit.hour}`
}

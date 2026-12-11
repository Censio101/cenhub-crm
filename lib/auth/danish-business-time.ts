const COPENHAGEN = "Europe/Copenhagen"

const WEEKDAY_INDEX: Record<string, number> = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7,
}

const WEEKDAY_DA = ["", "mandag", "tirsdag", "onsdag", "torsdag", "fredag", "lørdag", "søndag"]

export type CopenhagenParts = {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
  /** 1 = Monday … 7 = Sunday */
  weekday: number
}

type CalendarDate = {
  year: number
  month: number
  day: number
}

function part(parts: Intl.DateTimeFormatPart[], type: Intl.DateTimeFormatPartTypes): string {
  return parts.find((item) => item.type === type)?.value ?? ""
}

export function copenhagenParts(date: Date): CopenhagenParts {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: COPENHAGEN,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
    weekday: "short",
  }).formatToParts(date)

  let hour = Number(part(parts, "hour"))
  if (hour === 24) hour = 0

  return {
    year: Number(part(parts, "year")),
    month: Number(part(parts, "month")),
    day: Number(part(parts, "day")),
    hour,
    minute: Number(part(parts, "minute")),
    second: Number(part(parts, "second")),
    weekday: WEEKDAY_INDEX[part(parts, "weekday")] ?? 0,
  }
}

function timezoneOffsetMs(instant: Date): number {
  const local = copenhagenParts(instant)
  const asUtc = Date.UTC(local.year, local.month - 1, local.day, local.hour, local.minute, local.second)
  return asUtc - instant.getTime()
}

/** 08:00 or any other clock time in Denmark, as a UTC instant. */
export function copenhagenAt(year: number, month: number, day: number, hour: number): Date {
  const guess = Date.UTC(year, month - 1, day, hour, 0, 0)
  let utc = guess - timezoneOffsetMs(new Date(guess))
  utc = guess - timezoneOffsetMs(new Date(utc))
  return new Date(utc)
}

function weekdayOf(date: CalendarDate): number {
  const sundayBased = new Date(Date.UTC(date.year, date.month - 1, date.day)).getUTCDay()
  return sundayBased === 0 ? 7 : sundayBased
}

function addCalendarDays(date: CalendarDate, days: number): CalendarDate {
  const next = new Date(Date.UTC(date.year, date.month - 1, date.day))
  next.setUTCDate(next.getUTCDate() + days)
  return {
    year: next.getUTCFullYear(),
    month: next.getUTCMonth() + 1,
    day: next.getUTCDate(),
  }
}

/**
 * Morning the reminder may go out: 08:00 Copenhagen, N weekdays after the issue.
 * Saturday and Sunday are not counted. A weekend issue starts from Monday.
 */
export function businessMorning(from: Date, weekdays: number): Date {
  if (!Number.isInteger(weekdays) || weekdays < 1) {
    throw new Error("Weekdays must be at least 1")
  }

  const issued = copenhagenParts(from)
  let cursor: CalendarDate = { year: issued.year, month: issued.month, day: issued.day }
  if (issued.weekday === 6) cursor = addCalendarDays(cursor, 2)
  else if (issued.weekday === 7) cursor = addCalendarDays(cursor, 1)

  for (let step = 0; step < weekdays; step += 1) {
    cursor = addCalendarDays(cursor, 1)
    while (weekdayOf(cursor) >= 6) cursor = addCalendarDays(cursor, 1)
  }

  return copenhagenAt(cursor.year, cursor.month, cursor.day, 8)
}

/** True only during the 08:00 hour on a Monday–Friday in Denmark. */
export function isDanishWeekdaySendSlot(now: Date): boolean {
  const local = copenhagenParts(now)
  return local.weekday >= 1 && local.weekday <= 5 && local.hour === 8
}

export function isBusinessMorningReached(now: Date, morning: Date): boolean {
  return now.getTime() >= morning.getTime() && isDanishWeekdaySendSlot(now)
}

/** "om 24 timer" when the link ends the next morning. Otherwise the Danish weekday. */
export function inviteExpiryPhrase(now: Date, expiresAt: Date): string {
  const today = copenhagenParts(now)
  const expiry = copenhagenParts(expiresAt)
  const tomorrow = addCalendarDays(today, 1)
  const nextMorning =
    expiry.year === tomorrow.year && expiry.month === tomorrow.month && expiry.day === tomorrow.day
  if (nextMorning) return "om 24 timer"
  const name = WEEKDAY_DA[expiry.weekday]
  return name ? `på ${name}` : "snart"
}

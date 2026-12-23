import { copenhagenParts } from "@/lib/auth/danish-business-time"

const DAY_MS = 86_400_000

/** Easter Sunday (Gregorian calendar), as UTC midnight. */
function easterSunday(year: number): number {
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const g = Math.floor((8 * b + 13) / 25)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31)
  const day = ((h + l - 7 * m + 114) % 31) + 1
  return Date.UTC(year, month - 1, day)
}

/** Days from Easter: Maundy Thursday, Good Friday, Easter Monday, Ascension Day, Whit Monday. */
const FROM_EASTER = [-3, -2, 1, 39, 50]
/** New Year's Day, Christmas Eve (most offices are closed), Christmas Day and Boxing Day. */
const FIXED: readonly [month: number, day: number][] = [
  [1, 1],
  [12, 24],
  [12, 25],
  [12, 26],
]

export function isDanishHoliday(year: number, month: number, day: number): boolean {
  if (FIXED.some(([m, d]) => m === month && d === day)) return true
  const fromEaster = (Date.UTC(year, month - 1, day) - easterSunday(year)) / DAY_MS
  return FROM_EASTER.includes(fromEaster)
}

/** The day and hour in Denmark, and whether people are at work that day. */
export function danishWorkday(now: Date): { date: string; hour: number; isWorkday: boolean } {
  const { year, month, day, hour, weekday } = copenhagenParts(now)
  return {
    date: `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
    hour,
    isWorkday: weekday <= 5 && !isDanishHoliday(year, month, day),
  }
}

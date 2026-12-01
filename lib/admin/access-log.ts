import type { SupabaseClient } from "@supabase/supabase-js"

import type { UserRole } from "@/lib/db/types"

export const ACCESS_LOG_PAGE_SIZE = 50
export const ACCESS_LOG_TIMEZONE = "Europe/Copenhagen"

export type AccessEventName = "login" | "logout"
export type AccessAudience = "clients" | "admins"
export type AccessRange = "today" | "7d" | "30d" | "all" | "custom"

const CLIENT_ROLES: UserRole[] = ["client_admin", "client_user"]

export type AccessEventInsert = {
  event: AccessEventName
  session_id: string
  user_id: string
  email: string | null
  full_name: string | null
  role: UserRole
  organization_id: string | null
  organization_name: string | null
}

type AccessProfile = {
  id: string
  organization_id: string | null
  role: UserRole
  email: string | null
  full_name: string | null
}

export function buildAccessEventInsert(input: {
  event: AccessEventName
  sessionId: string
  profile: AccessProfile | null
  organizationName: string | null
}): AccessEventInsert | null {
  const { profile } = input
  if (!profile || !input.sessionId) return null
  const isAdmin = profile.role === "censio_admin"
  return {
    event: input.event,
    session_id: input.sessionId,
    user_id: profile.id,
    email: profile.email,
    full_name: profile.full_name,
    role: profile.role,
    organization_id: isAdmin ? null : profile.organization_id,
    organization_name: isAdmin ? null : input.organizationName,
  }
}

export function isUniqueViolation(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false
  return error.code === "23505" || /duplicate key/i.test(error.message ?? "")
}

export function accessLogRoles(audience: AccessAudience): UserRole[] {
  return audience === "admins" ? ["censio_admin"] : CLIENT_ROLES
}

export type ParsedAccessLogQuery = {
  audience: AccessAudience
  range: AccessRange
  event: AccessEventName | null
  q: string
  page: number
  clientSlug: string | null
  from: string | null
  to: string | null
  hidePreview: boolean
  format: "json" | "csv"
}

const YMD = /^\d{4}-\d{2}-\d{2}$/

export function parseAccessLogQuery(params: URLSearchParams): ParsedAccessLogQuery {
  const audience: AccessAudience = params.get("audience") === "admins" ? "admins" : "clients"
  const from = YMD.test(params.get("from") ?? "") ? params.get("from") : null
  const to = YMD.test(params.get("to") ?? "") ? params.get("to") : null
  const rangeParam = params.get("range")
  const range: AccessRange =
    from || to
      ? "custom"
      : rangeParam === "today" || rangeParam === "7d" || rangeParam === "all" || rangeParam === "30d"
        ? rangeParam
        : "30d"
  const eventParam = params.get("event")
  const event: AccessEventName | null =
    eventParam === "login" || eventParam === "logout" ? eventParam : null
  const q = (params.get("q") ?? "").trim().slice(0, 80)
  const page = Math.max(1, Math.floor(Number(params.get("page")) || 1))
  const clientSlug = (params.get("client") ?? "").trim() || null
  return {
    audience,
    range,
    event,
    q,
    page,
    clientSlug: audience === "admins" ? null : clientSlug,
    from,
    to,
    hidePreview: params.get("preview") !== "1",
    format: params.get("format") === "csv" ? "csv" : "json",
  }
}

/** Sample rows inserted for the UI, or any address at example.com. */
export function isPreviewAccessEvent(input: {
  email: string | null
  sessionId: string | null
}): boolean {
  const email = input.email?.trim().toLowerCase() ?? ""
  if (email.endsWith("@example.com")) return true
  return (input.sessionId ?? "").startsWith("preview-")
}

/** The later of two timestamps. Used so last sign-in matches the event list. */
export function laterIso(left: string | null, right: string | null): string | null {
  if (!left) return right
  if (!right) return left
  return left > right ? left : right
}

/** Start of the Copenhagen window. Null means the full retained history. */
export function accessRangeStart(range: AccessRange, now = new Date()): string | null {
  if (range === "all" || range === "custom") return null
  const daysAgo = range === "today" ? 0 : range === "7d" ? 6 : 29
  return copenhagenDayStartIso(daysAgo, now)
}

export function accessWindow(
  input: { range: AccessRange; from: string | null; to: string | null },
  now = new Date()
): { start: string | null; end: string | null } {
  if (input.from || input.to) {
    return {
      start: input.from ? copenhagenDateStartIso(input.from) : null,
      end: input.to ? copenhagenDateStartIso(nextYmd(input.to)) : null,
    }
  }
  return { start: accessRangeStart(input.range, now), end: null }
}

function nextYmd(ymd: string): string {
  const [year, month, day] = ymd.split("-").map(Number)
  return new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10)
}

export function copenhagenDateStartIso(ymd: string): string | null {
  if (!YMD.test(ymd)) return null
  const [year, month, day] = ymd.split("-").map(Number)
  const utcMidnight = Date.UTC(year, month - 1, day)
  const offsetMinutes = copenhagenOffsetMinutes(new Date(utcMidnight))
  const start = utcMidnight - offsetMinutes * 60_000
  const corrected = copenhagenOffsetMinutes(new Date(start))
  return new Date(utcMidnight - corrected * 60_000).toISOString()
}

export function copenhagenDayStartIso(daysAgo: number, now = new Date()): string {
  const ymd = new Intl.DateTimeFormat("en-CA", {
    timeZone: ACCESS_LOG_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now)
  const [year, month, day] = ymd.split("-").map(Number)
  const utcMidnight = Date.UTC(year, month - 1, day - daysAgo)
  const offsetMinutes = copenhagenOffsetMinutes(new Date(utcMidnight))
  const start = utcMidnight - offsetMinutes * 60_000
  const corrected = copenhagenOffsetMinutes(new Date(start))
  return new Date(utcMidnight - corrected * 60_000).toISOString()
}

function copenhagenOffsetMinutes(date: Date): number {
  const part =
    new Intl.DateTimeFormat("en-US", {
      timeZone: ACCESS_LOG_TIMEZONE,
      timeZoneName: "shortOffset",
    })
      .formatToParts(date)
      .find((item) => item.type === "timeZoneName")?.value ?? "GMT+1"
  const match = part.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/)
  if (!match) return 60
  const sign = match[1] === "-" ? -1 : 1
  return sign * (Number(match[2]) * 60 + Number(match[3] ?? 0))
}

export function accessEventsToCsv(
  events: {
    createdAt: string
    fullName: string | null
    email: string | null
    role: string
    event: string
    organizationName: string | null
    preview: boolean
  }[]
): string {
  const header = ["When", "Person", "Email", "Role", "Event", "Client", "Preview"]
  const lines = events.map((row) =>
    [
      row.createdAt,
      row.fullName ?? "",
      row.email ?? "",
      row.role,
      row.event,
      row.organizationName ?? "",
      row.preview ? "yes" : "no",
    ]
      .map(csvCell)
      .join(",")
  )
  return [header.join(","), ...lines].join("\n")
}

function csvCell(value: string): string {
  if (/[",\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`
  return value
}

export function escapeIlike(value: string): string {
  return value.replace(/[%_\\,().]/g, "")
}

export async function anonymizeAccessEventsForUser(
  admin: SupabaseClient,
  userId: string
): Promise<void> {
  const { error } = await admin
    .from("access_events")
    .update({ email: null, full_name: null })
    .eq("user_id", userId)
  if (error && error.code !== "42P01") throw error
}

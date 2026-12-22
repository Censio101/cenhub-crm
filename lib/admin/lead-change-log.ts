import {
  accessWindow,
  escapeIlike,
  type AccessRange,
} from "@/lib/admin/access-log"
import type { LeadAuditAction, LeadAuditSource } from "@/lib/db/lead-audit-repository"

export const LEAD_CHANGE_LOG_PAGE_SIZE = 50

export const LEAD_CHANGE_ACTIONS: readonly LeadAuditAction[] = [
  "created",
  "updated",
  "soft_deleted",
  "restored",
  "hard_deleted",
]

/** Person filter value for changes made by webhooks, Meta, imports, or the system. */
export const LEAD_CHANGE_NO_PERSON = "none"

export type LeadChangeLogQuery = {
  range: AccessRange
  from: string | null
  to: string | null
  action: LeadAuditAction | null
  /** A user id, `none` for changes without a person, or null for everyone. */
  person: string | null
  q: string
  page: number
  includeOlder: boolean
}

const YMD = /^\d{4}-\d{2}-\d{2}$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function parseLeadChangeLogQuery(params: URLSearchParams): LeadChangeLogQuery {
  const from = YMD.test(params.get("from") ?? "") ? params.get("from") : null
  const to = YMD.test(params.get("to") ?? "") ? params.get("to") : null
  const rangeParam = params.get("range")
  const range: AccessRange =
    from || to
      ? "custom"
      : rangeParam === "today" || rangeParam === "7d" || rangeParam === "all" || rangeParam === "30d"
        ? rangeParam
        : "30d"
  const actionParam = params.get("action")
  const action = LEAD_CHANGE_ACTIONS.includes(actionParam as LeadAuditAction)
    ? (actionParam as LeadAuditAction)
    : null
  const personParam = (params.get("person") ?? "").trim()
  const person =
    personParam === LEAD_CHANGE_NO_PERSON || UUID.test(personParam) ? personParam : null

  return {
    range,
    from,
    to,
    action,
    person,
    q: (params.get("q") ?? "").trim().slice(0, 80),
    page: Math.max(1, Math.floor(Number(params.get("page")) || 1)),
    includeOlder: params.get("older") === "1",
  }
}

export function leadChangeWindow(query: LeadChangeLogQuery, now = new Date()) {
  return accessWindow({ range: query.range, from: query.from, to: query.to }, now)
}

/** `%` and `_` typed in the search box match themselves. */
export function leadChangeSearchPattern(q: string): string {
  return `%${escapeIlike(q)}%`
}

export type LeadChangeLogRow = {
  id: string
  action: LeadAuditAction
  source: LeadAuditSource
  leadId: string | null
  leadName: string | null
  leadEmail: string | null
  leadPhone: string | null
  actorUserId: string | null
  actorName: string | null
  actorEmail: string | null
  actorRole: string | null
  changes: { field: string; from: unknown; to: unknown }[] | null
  createdAt: string
}

export type LeadChangeLogPerson = {
  id: string
  name: string | null
  email: string | null
}

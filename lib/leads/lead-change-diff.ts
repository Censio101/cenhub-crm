import type { LeadRow } from "@/lib/db/types"

/** One stored value. Arrays are kept as lists; the screen joins them for display. */
export type LeadChangeValue = string | number | boolean | string[] | null

export type LeadFieldChange = {
  /** Built-in column key (for example `status`, `fullName`) or `custom:<fieldKey>`. */
  field: string
  from: LeadChangeValue
  to: LeadChangeValue
}

type BuiltinSpec = {
  field: string
  column: keyof LeadRow
  kind: "text" | "number" | "list"
}

/** Lead columns a person or an integration can change, in the order the log shows them. */
const BUILTIN_FIELDS: readonly BuiltinSpec[] = [
  { field: "status", column: "status", kind: "text" },
  { field: "fullName", column: "full_name", kind: "text" },
  { field: "email", column: "email", kind: "text" },
  { field: "phone", column: "phone", kind: "text" },
  { field: "segment", column: "segment", kind: "text" },
  { field: "companyName", column: "company_name", kind: "text" },
  { field: "address", column: "address", kind: "text" },
  { field: "zipCode", column: "zip_code", kind: "text" },
  { field: "city", column: "city", kind: "text" },
  { field: "serviceIds", column: "service_labels", kind: "list" },
  { field: "platform", column: "platform", kind: "text" },
  { field: "date", column: "lead_date", kind: "text" },
  { field: "time", column: "lead_time", kind: "text" },
  { field: "salesPrice", column: "sales_price", kind: "number" },
  { field: "profit", column: "profit", kind: "number" },
  { field: "ltv", column: "ltv", kind: "number" },
  { field: "wonDate", column: "won_date", kind: "text" },
  { field: "metaAdId", column: "meta_ad_id", kind: "text" },
]

export const CUSTOM_FIELD_PREFIX = "custom:"

function textValue(value: unknown): string | null {
  if (value === null || value === undefined) return null
  const text = String(value).trim()
  return text === "" ? null : text
}

function numberValue(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

function listValue(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null
  const items = value.map((item) => String(item).trim()).filter(Boolean)
  return items.length > 0 ? items : null
}

/** Custom field values come in as text, numbers, booleans, lists, or an uploaded file path. */
export function customFieldValue(value: unknown): LeadChangeValue {
  if (value === null || value === undefined) return null
  if (typeof value === "number" || typeof value === "boolean") return value
  if (Array.isArray(value)) return listValue(value)
  if (typeof value === "object") return JSON.stringify(value)
  return textValue(value)
}

function sameValue(a: LeadChangeValue, b: LeadChangeValue): boolean {
  if (Array.isArray(a) || Array.isArray(b)) {
    return JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
  }
  return a === b
}

function builtinValue(row: LeadRow, spec: BuiltinSpec): LeadChangeValue {
  const raw = row[spec.column]
  if (spec.kind === "number") return numberValue(raw)
  if (spec.kind === "list") return listValue(raw)
  return textValue(raw)
}

/** Fields whose value differs between two saved versions of a lead. Empty when nothing changed. */
export function diffLeadRows(before: LeadRow, after: LeadRow): LeadFieldChange[] {
  const changes: LeadFieldChange[] = []

  for (const spec of BUILTIN_FIELDS) {
    const from = builtinValue(before, spec)
    const to = builtinValue(after, spec)
    if (!sameValue(from, to)) changes.push({ field: spec.field, from, to })
  }

  const beforeCustom = before.custom_fields ?? {}
  const afterCustom = after.custom_fields ?? {}
  const keys = [...new Set([...Object.keys(beforeCustom), ...Object.keys(afterCustom)])].sort()
  for (const key of keys) {
    const from = customFieldValue(beforeCustom[key])
    const to = customFieldValue(afterCustom[key])
    if (!sameValue(from, to)) changes.push({ field: `${CUSTOM_FIELD_PREFIX}${key}`, from, to })
  }

  return changes
}

/** Reads a stored `changes` value back, dropping anything that is not a change entry. */
export function parseLeadFieldChanges(value: unknown): LeadFieldChange[] | null {
  if (!Array.isArray(value)) return null
  return value.filter(
    (entry): entry is LeadFieldChange =>
      Boolean(entry) &&
      typeof entry === "object" &&
      typeof (entry as LeadFieldChange).field === "string" &&
      "from" in entry &&
      "to" in entry
  )
}

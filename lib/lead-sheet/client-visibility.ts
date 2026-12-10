import { activeSheetColumns } from "@/lib/lead-sheet/form-steps"
import { shouldUseNotesTextareaField } from "@/lib/lead-sheet/notes-field"
import { isInternalQualityField } from "@/lib/lead-sheet/quality"
import {
  isLockedBuiltinKey,
  type LeadSheetTemplateColumn,
  type ResolvedLeadSheetConfig,
} from "@/lib/lead-sheet/types"

/**
 * Webhook fields about where a lead came from. Censio admins see them.
 * Client admins and client users never do, even if a template marks the column visible.
 */
export const CENSIO_ONLY_LEAD_FIELD_KEYS = ["source", "campaign", "keyword"] as const

export function isCensioOnlyLeadField(fieldKey: string): boolean {
  const key = fieldKey.trim().toLowerCase()
  return (CENSIO_ONLY_LEAD_FIELD_KEYS as readonly string[]).includes(key)
}

export function isCensioOnlyColumn(column: LeadSheetTemplateColumn): boolean {
  return column.kind === "custom" && isCensioOnlyLeadField(column.customField.fieldKey)
}

/** Stable id of a column inside `organizations.hidden_column_keys`. */
export function columnVisibilityKey(column: LeadSheetTemplateColumn): string {
  return column.kind === "builtin"
    ? `builtin:${column.builtinKey}`
    : `custom:${column.customField.fieldKey}`
}

/** Locked columns are always in a template and always shown to the client. */
export function isColumnLocked(column: LeadSheetTemplateColumn): boolean {
  if (column.kind === "builtin") return isLockedBuiltinKey(column.builtinKey)
  if (isInternalQualityField(column.customField.fieldKey, column.customField.label)) return true
  return shouldUseNotesTextareaField(column.customField.label, column.customField.fieldKey)
}

/** Why a column is (or is not) hidden from the client dashboard. */
export function columnVisibility(
  column: LeadSheetTemplateColumn,
  clientHiddenKeys: readonly string[]
): { hidden: boolean; byTemplate: boolean; byClient: boolean; locked: boolean } {
  const locked = isColumnLocked(column)
  const byTemplate = !locked && Boolean(column.hiddenForClient)
  const byClient = !locked && clientHiddenKeys.includes(columnVisibilityKey(column))
  return { hidden: byTemplate || byClient, byTemplate, byClient, locked }
}

/** The sheet as the client's dashboard should show it: hidden columns removed. */
export function visibleColumnsForClient(
  config: ResolvedLeadSheetConfig,
  clientHiddenKeys: readonly string[]
): ResolvedLeadSheetConfig {
  return {
    ...config,
    // The Form steps column only exists when the template chooses to show it.
    columns: activeSheetColumns(config).filter(
      (column) => !columnVisibility(column, clientHiddenKeys).hidden
    ),
  }
}

/**
 * Dashboard columns for this viewer. Client admins and client users never receive the
 * Google Ads source columns. A Censio admin does, even when the template hides them.
 */
export function visibleColumnsForViewer(
  config: ResolvedLeadSheetConfig,
  clientHiddenKeys: readonly string[],
  censioAdmin: boolean
): ResolvedLeadSheetConfig {
  return {
    ...config,
    columns: activeSheetColumns(config).filter((column) => {
      if (isCensioOnlyColumn(column)) return censioAdmin
      return !columnVisibility(column, clientHiddenKeys).hidden
    }),
  }
}

/** Custom field keys the client must not see (for stripping values out of API responses). */
export function hiddenCustomFieldKeys(
  config: ResolvedLeadSheetConfig,
  clientHiddenKeys: readonly string[]
): string[] {
  return config.columns
    .filter(
      (column): column is Extract<LeadSheetTemplateColumn, { kind: "custom" }> =>
        column.kind === "custom" && columnVisibility(column, clientHiddenKeys).hidden
    )
    .map((column) => column.customField.fieldKey)
}

/** Custom field keys this viewer must not receive. */
export function hiddenCustomFieldKeysForViewer(
  config: ResolvedLeadSheetConfig,
  clientHiddenKeys: readonly string[],
  censioAdmin: boolean
): string[] {
  const hidden = new Set(hiddenCustomFieldKeys(config, clientHiddenKeys))
  for (const column of config.columns) {
    if (column.kind !== "custom" || !isCensioOnlyLeadField(column.customField.fieldKey)) continue
    if (censioAdmin) hidden.delete(column.customField.fieldKey)
    else hidden.add(column.customField.fieldKey)
  }
  return [...hidden]
}

/**
 * Keeps only keys that belong to a hideable column of this sheet (drops locked, unknown and
 * duplicate entries), so the stored list never carries junk.
 */
export function sanitizeClientHiddenKeys(
  input: readonly unknown[],
  config: ResolvedLeadSheetConfig
): string[] {
  const hideable = new Set(
    config.columns.filter((column) => !isColumnLocked(column)).map(columnVisibilityKey)
  )
  const out: string[] = []
  for (const value of input) {
    if (typeof value !== "string" || !hideable.has(value) || out.includes(value)) continue
    out.push(value)
  }
  return out
}

/** Removes hidden custom values from a lead before it is sent to a client. */
export function stripHiddenCustomFields<T extends { customFields?: Record<string, unknown> }>(
  lead: T,
  hiddenKeys: readonly string[]
): T {
  if (hiddenKeys.length === 0 || !lead.customFields) return lead
  const customFields = { ...lead.customFields }
  for (const key of hiddenKeys) delete customFields[key]
  return { ...lead, customFields }
}

export const BUILTIN_COLUMN_KEYS = [
  "date",
  "fullName",
  "email",
  "phone",
  "segment",
  "companyName",
  "address",
  "zipCode",
  "city",
  "serviceIds",
  "metaAdId",
  "status",
  "wonDate",
  "salesPrice",
  "profit",
  "ltv",
  "formProgress",
] as const

export type BuiltinColumnKey = (typeof BUILTIN_COLUMN_KEYS)[number]

export const CUSTOM_FIELD_TYPES = [
  "text",
  "textarea",
  "date",
  "time",
  "number",
  "select",
  "image",
] as const

export type CustomFieldType = (typeof CUSTOM_FIELD_TYPES)[number]

export const SERVICE_IDS_EDITORS = ["picker", "text"] as const
export type ServiceIdsEditor = (typeof SERVICE_IDS_EDITORS)[number]

export function isServiceIdsEditor(value: unknown): value is ServiceIdsEditor {
  return typeof value === "string" && (SERVICE_IDS_EDITORS as readonly string[]).includes(value)
}

export type LeadSheetCustomFieldDef = {
  id: string
  fieldKey: string
  label: string
  fieldType: CustomFieldType
  required: boolean
  /**
   * Only Censio admins see this column and its values. Absent means visible. Can go from true
   * to false, never back.
   */
  adminOnly?: boolean
  config: {
    options?: string[]
    /** Select fields only. Absent or false means one choice. */
    multiple?: boolean
    maxFileBytes?: number
  }
}

export type LeadSheetTemplateColumn =
  | {
      id: string
      sortIndex: number
      kind: "builtin"
      builtinKey: BuiltinColumnKey
      /** Only on the "Form steps" column: the template's total number of form steps. */
      formStepsTotal?: number | null
      /** The template hides this column from the client dashboard (data is still collected). */
      hiddenForClient?: boolean
      /** When false, omit from webhook docs, mapping, and inbound custom field handling. */
      webhookIncluded?: boolean
      /** Built-in Services column only: picker = CRM multi-select; text = show inbound labels. */
      serviceIdsEditor?: ServiceIdsEditor
    }
  | {
      id: string
      sortIndex: number
      kind: "custom"
      customField: LeadSheetCustomFieldDef
      /**
       * Multi-line text columns only: open the text as a formatted list (bold labels, values on
       * the right) when it holds "Label: value" lines. Off unless switched on for this column.
       */
      formattedView?: boolean
      /** The template hides this column from the client dashboard (data is still collected). */
      hiddenForClient?: boolean
      /** When false, omit from webhook docs, mapping, and inbound custom field handling. */
      webhookIncluded?: boolean
    }

/** A field in the library: built-in (fixed, locked) or custom (created by an admin). */
export type LeadSheetLibraryField =
  | { kind: "builtin"; builtinKey: BuiltinColumnKey }
  | {
      kind: "custom"
      customField: LeadSheetCustomFieldDef
      /** How many templates currently use the field. */
      templateCount: number
    }

/**
 * Built-in fields every template must contain and no one can hide or remove from the client
 * dashboard. Profit and LTV stay optional: a client can hide them from the sheet.
 */
export const LOCKED_BUILTIN_KEYS: readonly BuiltinColumnKey[] = [
  "fullName",
  "email",
  "phone",
  "date",
  "status",
  "salesPrice",
]

export function isLockedBuiltinKey(key: string): boolean {
  return (LOCKED_BUILTIN_KEYS as readonly string[]).includes(key)
}

export type LeadSheetColumnPreviewItem =
  { kind: "builtin"; builtinKey: BuiltinColumnKey } | { kind: "custom"; label: string }

export type LeadSheetTemplateSummary = {
  id: string
  name: string
  description: string
  isSystemDefault: boolean
  isShared: boolean
  organizationId: string | null
  sourceTemplateId: string | null
  /** @deprecated Templates use categoryIds for industry tags; kept for legacy reads. */
  subcategoryIds: string[]
  categoryIds: string[]
  /**
   * Partial steps: the form may post a lead before it is finished, and later calls with the
   * same lead id fill that row. Separate from showing the column.
   */
  formPartialSteps?: boolean
  /**
   * Show the Form steps column on the sheet. Templates that already stored a step total are
   * turned on by migration, so their column stays visible.
   */
  formStepsColumn?: boolean
  /** Shared total for every form. null = show the step each form sent, with no n / total. */
  formStepsTotal?: number | null
  columnCount?: number
  columnPreview?: LeadSheetColumnPreviewItem[]
  /** Number of clients currently on this template (only set when requested). */
  clientCount?: number
}

/** A client that uses a template. */
export type TemplateClientRef = { id: string; slug: string; name: string }

export type ResolvedLeadSheetConfig = {
  template: LeadSheetTemplateSummary
  columns: LeadSheetTemplateColumn[]
}

export type BusinessCategory = {
  id: string
  slug: string
  nameDa: string
  nameEn: string
  sortIndex: number
  subcategories: BusinessSubcategory[]
}

export type BusinessSubcategory = {
  id: string
  categoryId: string
  slug: string
  nameDa: string
  nameEn: string
  sortIndex: number
}

export function isBuiltinColumnKey(value: string): value is BuiltinColumnKey {
  return (BUILTIN_COLUMN_KEYS as readonly string[]).includes(value)
}

export function isCustomFieldType(value: string): value is CustomFieldType {
  return (CUSTOM_FIELD_TYPES as readonly string[]).includes(value)
}

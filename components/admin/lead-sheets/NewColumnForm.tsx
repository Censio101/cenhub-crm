"use client"

import { useState } from "react"
import { EyeIcon, InfoIcon, ShieldCheckIcon } from "lucide-react"

import { adminFieldClass } from "@/components/admin/admin-ui-styles"
import { FIELD_TYPE_ICONS, fieldTypeLabelKey } from "@/components/admin/lead-sheets/field-type-meta"
import { SelectChoiceMode } from "@/components/admin/lead-sheets/SelectChoiceMode"
import { SelectOptionsInput } from "@/components/admin/lead-sheets/SelectOptionsInput"
import { useLanguage } from "@/components/i18n/LanguageProvider"
import { isValidFieldKey, suggestFieldKey } from "@/lib/lead-sheet/field-key"
import { builtinColumnLabelKey } from "@/lib/lead-sheet/lead-labels"
import { shouldUseNotesTextareaField } from "@/lib/lead-sheet/notes-field"
import { standardFieldForName } from "@/lib/lead-sheet/standard-field-names"
import {
  CUSTOM_FIELD_TYPES,
  type BuiltinColumnKey,
  type CustomFieldType,
} from "@/lib/lead-sheet/types"
import { cn } from "cn"

export type NewColumnValues = {
  label: string
  fieldType: CustomFieldType
  fieldKey: string
  options?: string[]
  /** Select fields only. False means one choice. */
  multiple?: boolean
  /** Only Censio admins see the column. Chosen here, never switched on later. */
  adminOnly: boolean
}

export function useNewColumnForm() {
  const [fieldType, setFieldType] = useState<CustomFieldType>("text")
  const [label, setLabel] = useState("")
  const [customKey, setCustomKey] = useState<string | null>(null)
  const [options, setOptions] = useState<string[]>([])
  const [multiple, setMultiple] = useState(false)
  const [adminOnly, setAdminOnly] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const suggestedKey = suggestFieldKey(label)
  const fieldKey = customKey ?? suggestedKey
  const keyValid = isValidFieldKey(fieldKey)
  const needsOptions = fieldType === "select"
  const optionsMissing = needsOptions && options.length === 0
  const showKeyError = !keyValid && (customKey !== null || label.trim().length > 0)
  const standardMatch = standardFieldForName(label)
  const canSubmit =
    label.trim().length > 0 && keyValid && !optionsMissing && !standardMatch && !saving
  const pristine = !label.trim() && customKey === null && options.length === 0 && !adminOnly

  function applyLabel(next: string) {
    setLabel(next)
    const key = customKey ?? suggestFieldKey(next)
    if (fieldType === "text" && shouldUseNotesTextareaField(next, key)) {
      setFieldType("textarea")
    }
  }

  function values(): NewColumnValues {
    return {
      label: label.trim(),
      fieldType,
      fieldKey,
      ...(needsOptions ? { options, multiple } : {}),
      adminOnly,
    }
  }

  return {
    fieldType,
    setFieldType,
    adminOnly,
    setAdminOnly,
    label,
    setLabel: applyLabel,
    customKey,
    setCustomKey,
    options,
    setOptions,
    multiple,
    setMultiple,
    saving,
    setSaving,
    error,
    setError,
    fieldKey,
    keyValid,
    showKeyError,
    needsOptions,
    optionsMissing,
    standardMatch,
    canSubmit,
    pristine,
    values,
  }
}

type FormProps = {
  form: ReturnType<typeof useNewColumnForm>
  sharedNote?: string | null
  autoFocus?: boolean
  fieldKeyId?: string
  onEnterSubmit?: () => void
  /** Standard columns already on this sheet. */
  usedBuiltinKeys?: ReadonlySet<string>
  /** Adds the standard column instead, when the typed name belongs to one. */
  onUseStandard?: (key: BuiltinColumnKey) => void
}

export function NewColumnForm({
  form,
  sharedNote,
  autoFocus,
  fieldKeyId = "add-column-field-key",
  onEnterSubmit,
  usedBuiltinKeys,
  onUseStandard,
}: FormProps) {
  const { t } = useLanguage()
  const {
    fieldType,
    setFieldType,
    label,
    setLabel,
    customKey,
    setCustomKey,
    options,
    setOptions,
    multiple,
    setMultiple,
    saving,
    fieldKey,
    showKeyError,
    needsOptions,
    optionsMissing,
    standardMatch,
    adminOnly,
    setAdminOnly,
    error,
  } = form
  const standardLabel = standardMatch ? t(builtinColumnLabelKey(standardMatch)) : ""
  const standardOnSheet = standardMatch ? Boolean(usedBuiltinKeys?.has(standardMatch)) : false

  const onEnter = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault()
      onEnterSubmit?.()
    }
  }

  return (
    <div className="grid gap-4">
      <fieldset className="grid gap-1.5" disabled={saving}>
        <legend className="mb-1.5 text-sm font-medium">{t("leadSheetsColumnType")}</legend>
        <div role="radiogroup" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {CUSTOM_FIELD_TYPES.map((ft) => {
            const Icon = FIELD_TYPE_ICONS[ft]
            const selected = ft === fieldType
            return (
              <button
                key={ft}
                type="button"
                role="radio"
                aria-checked={selected}
                className={cn(
                  "flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30",
                  selected
                    ? "border-primary bg-primary/5 font-medium text-primary"
                    : "border-[#d3c3b2] bg-white hover:border-primary/45"
                )}
                onClick={() => setFieldType(ft)}
              >
                <Icon className="size-4 shrink-0" aria-hidden />
                <span className="truncate">{t(fieldTypeLabelKey(ft))}</span>
              </button>
            )
          })}
        </div>
      </fieldset>

      <fieldset className="grid gap-1.5" disabled={saving}>
        <legend className="mb-1.5 text-sm font-medium">{t("leadSheetsVisibility")}</legend>
        <div role="radiogroup" className="grid grid-cols-2 gap-2">
          {([false, true] as const).map((value) => {
            const selected = adminOnly === value
            const Icon = value ? ShieldCheckIcon : EyeIcon
            return (
              <button
                key={String(value)}
                type="button"
                role="radio"
                aria-checked={selected}
                className={cn(
                  "flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30",
                  selected
                    ? value
                      ? "border-[#5c4a32] bg-[#5c4a32]/5 font-medium text-[#5c4a32]"
                      : "border-primary bg-primary/5 font-medium text-primary"
                    : "border-[#d3c3b2] bg-white hover:border-primary/45"
                )}
                onClick={() => setAdminOnly(value)}
              >
                <Icon className="size-4 shrink-0" aria-hidden />
                <span className="truncate">
                  {t(value ? "leadSheetsAdminOnly" : "leadSheetsVisibleToClient")}
                </span>
              </button>
            )
          })}
        </div>
        {adminOnly ? (
          <p className="text-xs text-muted-foreground">{t("leadSheetsAdminOnlyCreateNote")}</p>
        ) : null}
      </fieldset>

      <label className="grid gap-1 text-sm">
        <span className="font-medium">{t("leadSheetsColumnName")}</span>
        <input
          className={adminFieldClass}
          value={label}
          autoFocus={autoFocus}
          maxLength={80}
          disabled={saving}
          placeholder={t("leadSheetsColumnNamePlaceholder")}
          onChange={(e) => setLabel(e.target.value)}
          onKeyDown={onEnter}
        />
      </label>

      {standardMatch ? (
        <div
          role="alert"
          className="grid gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900"
        >
          <p>
            {t(
              standardOnSheet ? "leadSheetsStandardNameOnSheet" : "leadSheetsStandardNameTaken"
            ).replace("{name}", standardLabel)}
          </p>
          {!standardOnSheet && onUseStandard ? (
            <button
              type="button"
              disabled={saving}
              className="justify-self-start rounded-full bg-primary px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-primary/90 disabled:opacity-60"
              onClick={() => onUseStandard(standardMatch)}
            >
              {t("leadSheetsUseStandardField").replace("{name}", standardLabel)}
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="grid gap-1 text-sm">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor={fieldKeyId} className="font-medium">
            {t("leadSheetsFieldKey")}
          </label>
          {customKey !== null ? (
            <button
              type="button"
              className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
              onClick={() => setCustomKey(null)}
            >
              {t("leadSheetsFieldKeyReset")}
            </button>
          ) : null}
        </div>
        <input
          id={fieldKeyId}
          className={cn(
            adminFieldClass,
            "h-10 font-mono text-sm",
            showKeyError && "border-red-400 focus:border-red-500"
          )}
          value={fieldKey}
          maxLength={48}
          disabled={saving}
          spellCheck={false}
          autoComplete="off"
          placeholder="budget"
          aria-invalid={showKeyError}
          onChange={(e) => setCustomKey(e.target.value.toLowerCase().replace(/[\s-]+/g, "_"))}
          onKeyDown={onEnter}
        />
        {showKeyError ? (
          <p className="text-xs text-red-700">{t("leadSheetsFieldKeyInvalid")}</p>
        ) : null}
      </div>

      {needsOptions ? (
        <div className="grid gap-3 text-sm">
          <SelectChoiceMode multiple={multiple} onChange={setMultiple} disabled={saving} />
          <span className="font-medium">{t("leadSheetsOptionsHeading")}</span>
          <SelectOptionsInput
            options={options}
            onChange={setOptions}
            disabled={saving}
            invalid={optionsMissing && label.trim().length > 0}
          />
        </div>
      ) : null}

      {fieldType === "image" ? (
        <div className="rounded-xl border border-dashed border-[#d3c3b2] bg-[#faf8f6] px-3 py-2.5 text-sm">
          <p className="text-muted-foreground">{t("leadSheetsImageColumnHint")}</p>
          <p className="mt-1.5 text-xs text-muted-foreground">
            {t("leadSheetsImageColumnExample")}{" "}
            <span className="font-medium text-primary underline underline-offset-2">
              {t("leadSheetImageLinkTextPlaceholder")}
            </span>
          </p>
        </div>
      ) : null}

      {sharedNote ? (
        <p className="flex items-start gap-2 rounded-lg border border-[#d3c3b2] bg-[#faf8f6] px-3 py-2 text-xs text-muted-foreground">
          <InfoIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          {sharedNote}
        </p>
      ) : null}

      {error ? (
        <p
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
        >
          {error}
        </p>
      ) : null}
    </div>
  )
}

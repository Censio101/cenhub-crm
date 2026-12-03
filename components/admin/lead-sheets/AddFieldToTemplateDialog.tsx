"use client"

import { useState } from "react"
import { Loader2Icon, PlusIcon } from "lucide-react"

import {
  NewColumnForm,
  useNewColumnForm,
  type NewColumnValues,
} from "@/components/admin/lead-sheets/NewColumnForm"
import { ModalShell } from "@/components/admin/ModalShell"
import { useLanguage } from "@/components/i18n/LanguageProvider"
import { Button } from "@/components/ui/button"
import { builtinColumnLabelKey } from "@/lib/lead-sheet/lead-labels"
import { BUILTIN_COLUMN_KEYS, type BuiltinColumnKey } from "@/lib/lead-sheet/types"

export type FieldRef = { builtinKey: string } | { customFieldId: string }

type Props = {
  usedBuiltinKeys: ReadonlySet<string>
  sharedNote?: string | null
  /** Client settings: the new-field form only. */
  createOnly?: boolean
  /** Shared and standard templates: unused standard columns, plus the new-field form. */
  includeUnusedBuiltins?: boolean
  onPick: (field: FieldRef) => Promise<string | null>
  onCreateAndAdd?: (values: NewColumnValues) => Promise<string | null>
  onClose: () => void
}

export function AddFieldToTemplateDialog({
  usedBuiltinKeys,
  sharedNote,
  createOnly = false,
  includeUnusedBuiltins = false,
  onPick,
  onCreateAndAdd,
  onClose,
}: Props) {
  const { t } = useLanguage()
  const [pickingKey, setPickingKey] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const createForm = useNewColumnForm()

  const unusedBuiltins = includeUnusedBuiltins
    ? BUILTIN_COLUMN_KEYS.filter((key) => !usedBuiltinKeys.has(key))
    : []
  const createBusy = createForm.saving
  const busy = pickingKey !== null || createBusy

  async function pickBuiltin(builtinKey: BuiltinColumnKey) {
    if (busy) return
    setPickingKey(builtinKey)
    setError(null)
    const message = await onPick({ builtinKey })
    if (message) {
      setError(message)
      setPickingKey(null)
    }
  }

  async function submitCreate() {
    if (!onCreateAndAdd || !createForm.canSubmit) return
    createForm.setSaving(true)
    createForm.setError(null)
    const message = await onCreateAndAdd(createForm.values())
    if (message) {
      createForm.setError(message)
      createForm.setSaving(false)
    }
  }

  return (
    <ModalShell
      size="lg"
      title={createOnly ? t("leadSheetsAddFieldTabNew") : t("leadSheetsAddFieldTitle")}
      busy={busy}
      dismissible={createForm.pristine && !busy}
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>
            {t("leadSheetCancel")}
          </Button>
          <Button type="button" disabled={!createForm.canSubmit} onClick={() => void submitCreate()}>
            {createBusy ? <Loader2Icon className="size-4 animate-spin" /> : null}
            {t("leadSheetsAddColumn")}
          </Button>
        </>
      }
    >
      {unusedBuiltins.length > 0 ? (
        <div className="grid gap-2">
          <p className="text-sm font-medium">{t("leadSheetsAddBuiltinHeading")}</p>
          <ul className="grid max-h-40 gap-1.5 overflow-y-auto">
            {unusedBuiltins.map((key) => (
              <li key={key}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void pickBuiltin(key)}
                  className="flex w-full items-center gap-3 rounded-xl border border-[#e2d6c8] bg-white px-3 py-2.5 text-left text-sm transition-colors hover:border-primary/50 hover:bg-primary/5 disabled:opacity-60"
                >
                  <span className="min-w-0 flex-1 truncate font-medium">
                    {t(builtinColumnLabelKey(key))}
                  </span>
                  <span className="text-xs text-muted-foreground">{t("leadSheetBuiltinColumn")}</span>
                  {pickingKey === key ? (
                    <Loader2Icon className="size-4 animate-spin text-muted-foreground" />
                  ) : (
                    <PlusIcon className="size-4 text-muted-foreground" aria-hidden />
                  )}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <NewColumnForm
        form={createForm}
        sharedNote={sharedNote}
        autoFocus
        fieldKeyId="template-add-column-field-key"
        onEnterSubmit={() => void submitCreate()}
      />

      {error ? (
        <p
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
        >
          {error}
        </p>
      ) : null}
    </ModalShell>
  )
}

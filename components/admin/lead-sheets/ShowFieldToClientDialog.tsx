"use client"

import { useState } from "react"
import { AlertTriangleIcon, EyeIcon, Loader2Icon } from "lucide-react"

import { adminFieldClass } from "@/components/admin/admin-ui-styles"
import { ModalShell } from "@/components/admin/ModalShell"
import { useLanguage } from "@/components/i18n/LanguageProvider"
import { Button } from "@/components/ui/button"
import type { LeadSheetCustomFieldDef, TemplateClientRef } from "@/lib/lead-sheet/types"
import { useAsyncEffect } from "@/lib/react/use-async-effect"

type Props = {
  field: Pick<LeadSheetCustomFieldDef, "id" | "label">
  /** Called with the field once it is visible to clients. */
  onShown: (field: LeadSheetCustomFieldDef) => void
  onClose: () => void
}

/**
 * Opens an admin-only field to clients for good. Lists the clients it affects and needs the
 * column name typed before the confirm button works.
 */
export function ShowFieldToClientDialog({ field, onShown, onClose }: Props) {
  const { t } = useLanguage()
  const [clients, setClients] = useState<TemplateClientRef[] | null>(null)
  const [typed, setTyped] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useAsyncEffect(
    async (signal) => {
      try {
        const res = await fetch(`/api/admin/lead-sheet-fields/${field.id}/show-to-client`, {
          cache: "no-store",
        })
        const data = (res.ok ? await res.json() : {}) as { clients?: TemplateClientRef[] }
        if (!signal.cancelled) setClients(data.clients ?? [])
      } catch {
        if (!signal.cancelled) setClients([])
      }
    },
    [field.id]
  )

  const matches = typed.trim() === field.label.trim()

  async function confirm() {
    if (!matches || saving) return
    setSaving(true)
    setError(null)
    try {
      const res = await fetch(`/api/admin/lead-sheet-fields/${field.id}/show-to-client`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmLabel: typed.trim() }),
      })
      const data = (await res.json().catch(() => ({}))) as {
        field?: LeadSheetCustomFieldDef
        error?: string
      }
      if (!res.ok || !data.field) throw new Error(data.error ?? t("leadSheetsLoadError"))
      onShown(data.field)
    } catch (e) {
      setError(e instanceof Error ? e.message : t("leadSheetsLoadError"))
      setSaving(false)
    }
  }

  return (
    <ModalShell
      title={t("leadSheetsShowFieldTitle").replace("{name}", field.label)}
      icon={<EyeIcon className="size-[18px]" />}
      onClose={onClose}
      dismissible={!saving && typed.length === 0}
      busy={saving}
      footer={
        <>
          <Button type="button" variant="ghost" disabled={saving} onClick={onClose}>
            {t("leadSheetCancel")}
          </Button>
          <Button type="button" disabled={!matches || saving} onClick={() => void confirm()}>
            {saving ? <Loader2Icon className="size-4 animate-spin" /> : null}
            {t("leadSheetsShowFieldConfirm")}
          </Button>
        </>
      }
    >
      <p className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-sm text-amber-950">
        <AlertTriangleIcon className="mt-0.5 size-4 shrink-0 text-amber-700" aria-hidden />
        <span>{t("leadSheetsShowFieldBody")}</span>
      </p>

      <div className="text-sm">
        <p className="font-medium">{t("leadSheetsShowFieldClientsHeading")}</p>
        {clients === null ? (
          <p className="mt-1 flex items-center gap-2 text-muted-foreground">
            <Loader2Icon className="size-3.5 animate-spin" aria-hidden />
            {t("loading")}
          </p>
        ) : clients.length === 0 ? (
          <p className="mt-1 text-muted-foreground">{t("leadSheetsShowFieldNoClients")}</p>
        ) : (
          <ul className="mt-1.5 flex flex-wrap gap-1.5">
            {clients.map((client) => (
              <li
                key={client.id}
                className="rounded-full border border-[#e2d6c8] bg-[#faf6f1] px-2.5 py-0.5 text-xs font-medium"
              >
                {client.name}
              </li>
            ))}
          </ul>
        )}
      </div>

      <label className="grid gap-1 text-sm">
        <span className="font-medium">
          {t("leadSheetsShowFieldType").replace("{name}", field.label)}
        </span>
        <input
          className={adminFieldClass}
          value={typed}
          autoFocus
          spellCheck={false}
          autoComplete="off"
          disabled={saving}
          placeholder={field.label}
          onChange={(e) => setTyped(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault()
              void confirm()
            }
          }}
        />
      </label>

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

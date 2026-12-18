"use client"

import { useState } from "react"
import { LayoutDashboardIcon, PencilIcon } from "lucide-react"

import { useAdminClient } from "@/components/admin/AdminClientContext"
import { ModalShell } from "@/components/admin/ModalShell"
import {
  adminIconBoxClass,
  adminOutlineButtonClass,
  adminSectionCardClass,
} from "@/components/admin/admin-ui-styles"
import { useLanguage } from "@/components/i18n/LanguageProvider"
import { Button } from "@/components/ui/button"
import { useActiveOrganization } from "@/hooks/useActiveOrganization"
import { useAsyncEffect } from "@/lib/react/use-async-effect"
import type { MetricId } from "@/lib/performance/types"
import type { CplBasis } from "@/lib/performance/visible-metrics"
import { cn } from "cn"

function MetricSwitch({
  checked,
  disabled,
  onChange,
  label,
}: {
  checked: boolean
  disabled?: boolean
  onChange: (next: boolean) => void
  label: string
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
        checked ? "bg-emerald-600" : "bg-[#d3c3b2]"
      )}
    >
      <span
        className={cn(
          "pointer-events-none absolute top-0.5 size-5 rounded-full bg-white shadow-sm transition-transform",
          checked ? "translate-x-[22px]" : "translate-x-0.5"
        )}
      />
    </button>
  )
}

/** Clear On / Off badge: green dot and text when on, grey when off. */
function StatusPill({ on }: { on: boolean }) {
  const { t } = useLanguage()
  return (
    <span
      className={cn(
        "inline-flex h-7 items-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold",
        on
          ? "border-emerald-200 bg-emerald-50 text-emerald-800"
          : "border-[#e0d7cc] bg-[#f4f0ea] text-muted-foreground"
      )}
    >
      <span
        className={cn("size-2 rounded-full", on ? "bg-emerald-600" : "bg-[#b9ada0]")}
        aria-hidden="true"
      />
      {on ? t("dashboardMetricsOn") : t("dashboardMetricsOff")}
    </span>
  )
}

type DashboardMetricsResponse = {
  hiddenMetrics?: MetricId[]
  cplBasis?: CplBasis
  error?: string
}

/**
 * Per-client dashboard KPI settings (Censio admin): whether POAS is shown, and whether CPL
 * counts all leads or qualified leads only. The card shows the status; changing it happens in
 * a dialog so it is never flipped by accident.
 */
export function AdminClientDashboardMetricsSection() {
  const { t } = useLanguage()
  const { slug } = useAdminClient()
  const { reload: reloadSession } = useActiveOrganization()
  const [hidden, setHidden] = useState<MetricId[]>([])
  const [cplBasis, setCplBasis] = useState<CplBasis>("leads")
  const [loaded, setLoaded] = useState(false)
  const [loadError, setLoadError] = useState(false)
  const [dialog, setDialog] = useState<"poas" | "cpl" | null>(null)
  const [draftVisible, setDraftVisible] = useState(true)
  const [draftCplBasis, setDraftCplBasis] = useState<CplBasis>("leads")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useAsyncEffect(async (signal) => {
    try {
      const response = await fetch(`/api/admin/organizations/${slug}/dashboard-metrics`, {
        cache: "no-store",
      })
      const data = (await response.json()) as DashboardMetricsResponse
      if (signal.cancelled) return
      if (response.ok) {
        setHidden(data.hiddenMetrics ?? [])
        setCplBasis(data.cplBasis ?? "leads")
      } else setLoadError(true)
    } catch {
      if (!signal.cancelled) setLoadError(true)
    } finally {
      if (!signal.cancelled) setLoaded(true)
    }
  }, [slug])

  const poasVisible = !hidden.includes("profit")

  function openDialog(next: "poas" | "cpl") {
    setDraftVisible(poasVisible)
    setDraftCplBasis(cplBasis)
    setError(null)
    setDialog(next)
  }

  function closeDialog() {
    if (saving) return
    setDialog(null)
    setError(null)
  }

  async function handleSave() {
    const body =
      dialog === "cpl"
        ? { cplBasis: draftCplBasis }
        : {
            hiddenMetrics: draftVisible
              ? hidden.filter((id) => id !== "profit")
              : [...new Set<MetricId>([...hidden, "profit"])],
          }
    setSaving(true)
    setError(null)
    try {
      const response = await fetch(`/api/admin/organizations/${slug}/dashboard-metrics`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      })
      const data = (await response.json()) as DashboardMetricsResponse
      if (!response.ok) throw new Error(data.error ?? t("dashboardMetricsSaveError"))
      setHidden(data.hiddenMetrics ?? hidden)
      setCplBasis(data.cplBasis ?? cplBasis)
      void reloadSession({ silent: true })
      setDialog(null)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t("dashboardMetricsSaveError"))
    } finally {
      setSaving(false)
    }
  }

  const unchanged =
    dialog === "cpl" ? draftCplBasis === cplBasis : draftVisible === poasVisible

  const status = (content: React.ReactNode) =>
    !loaded ? (
      <span className="text-sm text-muted-foreground">…</span>
    ) : loadError ? (
      <span className="text-sm text-danger-foreground">{t("dashboardMetricsLoadError")}</span>
    ) : (
      content
    )

  const editButton = (next: "poas" | "cpl") => (
    <Button
      type="button"
      variant="outline"
      className={adminOutlineButtonClass}
      disabled={!loaded || loadError}
      onClick={() => openDialog(next)}
    >
      <PencilIcon className="size-4" aria-hidden="true" />
      {t("dashboardMetricsEdit")}
    </Button>
  )

  return (
    <>
      <section className={cn(adminSectionCardClass, "overflow-hidden")}>
        <div className="flex items-center gap-3 border-b border-[#e8e0d8] bg-[#faf8f6]/80 px-5 py-3.5">
          <span className={adminIconBoxClass("neutral")} aria-hidden="true">
            <LayoutDashboardIcon className="size-[18px]" />
          </span>
          <h2 className="text-base font-semibold text-foreground">{t("dashboardMetricsSectionTitle")}</h2>
        </div>

        <div className="divide-y divide-[#efe7de]">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
            <div className="flex items-center gap-3">
              <p className="text-sm font-semibold text-foreground">{t("dashboardMetricsPoasLabel")}</p>
              {status(<StatusPill on={poasVisible} />)}
            </div>
            {editButton("poas")}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
            <div className="flex min-w-0 flex-wrap items-center gap-3">
              <p className="text-sm font-semibold text-foreground">{t("dashboardMetricsCplLabel")}</p>
              {status(
                <span className="inline-flex h-7 items-center rounded-full border border-[#e0d7cc] bg-[#f4f0ea] px-3 text-[13px] font-semibold text-foreground">
                  {t(cplBasis === "qualified" ? "dashboardMetricsCplQualified" : "dashboardMetricsCplAll")}
                </span>
              )}
            </div>
            {editButton("cpl")}
          </div>
        </div>
      </section>

      {dialog === "cpl" ? (
        <ModalShell
          title={t("dashboardMetricsCplLabel")}
          busy={saving}
          dismissible={!saving}
          onClose={closeDialog}
          footer={
            <>
              <Button
                type="button"
                variant="outline"
                className={adminOutlineButtonClass}
                disabled={saving}
                onClick={closeDialog}
              >
                {t("dashboardMetricsCancel")}
              </Button>
              <Button type="button" disabled={saving || unchanged} onClick={() => void handleSave()}>
                {saving ? t("dashboardMetricsSaving") : t("dashboardMetricsSave")}
              </Button>
            </>
          }
        >
          <div role="radiogroup" aria-label={t("dashboardMetricsCplLabel")} className="grid gap-2">
            {(["leads", "qualified"] as const).map((value) => {
              const selected = draftCplBasis === value
              return (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  disabled={saving}
                  onClick={() => setDraftCplBasis(value)}
                  className={cn(
                    "grid gap-0.5 rounded-xl border px-4 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30",
                    selected
                      ? "border-primary bg-primary/5"
                      : "border-[#e8e0d8] bg-white hover:border-primary/45"
                  )}
                >
                  <span className={cn("text-sm font-semibold", selected && "text-primary")}>
                    {t(value === "qualified" ? "dashboardMetricsCplQualified" : "dashboardMetricsCplAll")}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {t(
                      value === "qualified"
                        ? "dashboardMetricsCplQualifiedHint"
                        : "dashboardMetricsCplAllHint"
                    )}
                  </span>
                </button>
              )
            })}
          </div>
          {error ? (
            <p className="mt-3 text-sm text-danger-foreground" role="alert">
              {error}
            </p>
          ) : null}
        </ModalShell>
      ) : null}

      {dialog === "poas" ? (
        <ModalShell
          title={t("dashboardMetricsPoasLabel")}
          busy={saving}
          dismissible={!saving}
          onClose={closeDialog}
          footer={
            <>
              <Button
                type="button"
                variant="outline"
                className={adminOutlineButtonClass}
                disabled={saving}
                onClick={closeDialog}
              >
                {t("dashboardMetricsCancel")}
              </Button>
              <Button type="button" disabled={saving || unchanged} onClick={() => void handleSave()}>
                {saving ? t("dashboardMetricsSaving") : t("dashboardMetricsSave")}
              </Button>
            </>
          }
        >
          <div className="flex items-center justify-between gap-4 rounded-xl border border-[#e8e0d8] bg-white px-4 py-3.5">
            <p className="text-sm font-semibold text-foreground">{t("dashboardMetricsToggleLabel")}</p>
            <div className="flex items-center gap-3">
              <StatusPill on={draftVisible} />
              <MetricSwitch
                checked={draftVisible}
                disabled={saving}
                onChange={setDraftVisible}
                label={t("dashboardMetricsToggleLabel")}
              />
            </div>
          </div>
          {error ? (
            <p className="mt-3 text-sm text-danger-foreground" role="alert">
              {error}
            </p>
          ) : null}
        </ModalShell>
      ) : null}
    </>
  )
}

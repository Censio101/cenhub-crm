"use client"

import { FormEvent, useCallback, useState } from "react"
import { BellIcon, Loader2Icon, Settings2Icon } from "lucide-react"

import { ModalShell } from "@/components/admin/ModalShell"
import {
  adminFieldClass,
  adminIconBoxClass,
  adminOutlineButtonClass,
  adminSectionCardClass,
} from "@/components/admin/admin-ui-styles"
import { useLanguage } from "@/components/i18n/LanguageProvider"
import { useAutoDismiss } from "@/hooks/useAutoDismiss"
import { Button } from "@/components/ui/button"
import type { Locale } from "@/lib/i18n/types"
import { useAsyncEffect } from "@/lib/react/use-async-effect"
import { cn } from "cn"

type AccessReminderSettingsDto = {
  enabled: boolean
  loginReminderDays: number
  inviteReminderDays: number
  inviteLifetimeDays: number
  eligibleAfter: string
}

function formatEligibleAfter(iso: string, locale: Locale): string {
  const time = Date.parse(iso)
  if (!Number.isFinite(time)) return iso
  return new Intl.DateTimeFormat(locale === "da" ? "da-DK" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(time)
}

function WorkspaceReminderToggle({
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

function AccessRemindersSettingsDialog({
  initial,
  busy,
  onClose,
  onSave,
}: {
  initial: AccessReminderSettingsDto
  busy: boolean
  onClose: () => void
  onSave: (patch: {
    loginReminderDays: number
    inviteReminderDays: number
    inviteLifetimeDays: number
  }) => Promise<void>
}) {
  const { t } = useLanguage()
  const [loginReminderDays, setLoginReminderDays] = useState(String(initial.loginReminderDays))
  const [inviteReminderDays, setInviteReminderDays] = useState(String(initial.inviteReminderDays))
  const [inviteLifetimeDays, setInviteLifetimeDays] = useState(String(initial.inviteLifetimeDays))
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    const login = Number(loginReminderDays)
    const inviteReminder = Number(inviteReminderDays)
    const inviteLifetime = Number(inviteLifetimeDays)
    if (![login, inviteReminder, inviteLifetime].every((n) => Number.isInteger(n))) {
      setError(t("accessRemindersDaysInvalid"))
      return
    }
    try {
      await onSave({
        loginReminderDays: login,
        inviteReminderDays: inviteReminder,
        inviteLifetimeDays: inviteLifetime,
      })
      onClose()
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : t("accessRemindersError"))
    }
  }

  return (
    <ModalShell
      title={t("accessRemindersSettingsTitle")}
      subtitle={t("accessRemindersSettingsSubtitle")}
      onClose={onClose}
      dismissible={!busy}
      busy={busy}
      size="md"
      icon={<Settings2Icon className="size-[18px]" />}
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            className={adminOutlineButtonClass}
            disabled={busy}
            onClick={onClose}
          >
            {t("filterRangeCancel")}
          </Button>
          <Button type="submit" form="access-reminders-settings-form" disabled={busy} aria-busy={busy}>
            {busy ? <Loader2Icon className="size-4 animate-spin" aria-hidden /> : null}
            {t("dashboardMetricsSave")}
          </Button>
        </>
      }
    >
      <form id="access-reminders-settings-form" className="grid gap-4" onSubmit={(e) => void handleSubmit(e)}>
        {error ? (
          <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-800" role="alert">
            {error}
          </p>
        ) : null}
        <label className="grid gap-1.5">
          <span className="text-[13px] font-semibold text-foreground">
            {t("accessRemindersLoginDaysLabel")}
          </span>
          <span className="text-[12px] text-muted-foreground">{t("accessRemindersLoginDaysHelp")}</span>
          <input
            className={adminFieldClass}
            type="number"
            min={1}
            step={1}
            value={loginReminderDays}
            disabled={busy}
            onChange={(event) => setLoginReminderDays(event.target.value)}
          />
        </label>
        <label className="grid gap-1.5">
          <span className="text-[13px] font-semibold text-foreground">
            {t("accessRemindersInviteReminderDaysLabel")}
          </span>
          <span className="text-[12px] text-muted-foreground">
            {t("accessRemindersInviteReminderDaysHelp")}
          </span>
          <input
            className={adminFieldClass}
            type="number"
            min={1}
            step={1}
            value={inviteReminderDays}
            disabled={busy}
            onChange={(event) => setInviteReminderDays(event.target.value)}
          />
        </label>
        <label className="grid gap-1.5">
          <span className="text-[13px] font-semibold text-foreground">
            {t("accessRemindersInviteLifetimeDaysLabel")}
          </span>
          <span className="text-[12px] text-muted-foreground">
            {t("accessRemindersInviteLifetimeDaysHelp")}
          </span>
          <input
            className={adminFieldClass}
            type="number"
            min={2}
            step={1}
            value={inviteLifetimeDays}
            disabled={busy}
            onChange={(event) => setInviteLifetimeDays(event.target.value)}
          />
        </label>
      </form>
    </ModalShell>
  )
}

type Props = {
  /** Shown on integrations page only — compact, no duplicate controls elsewhere required. */
  variant?: "full" | "summary"
  usersSettingsHref?: string
}

export function AccessRemindersWorkspaceCard({ variant = "full", usersSettingsHref }: Props) {
  const { t, locale } = useLanguage()
  const [settings, setSettings] = useState<AccessReminderSettingsDto | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [dialogOpen, setDialogOpen] = useState(false)

  const dismissNotice = useCallback(() => setNotice(null), [])
  const dismissActionError = useCallback(() => setActionError(null), [])
  useAutoDismiss(notice, dismissNotice)
  useAutoDismiss(actionError, dismissActionError, 6000)

  async function loadSettings(options?: { silent?: boolean }) {
    if (!options?.silent) {
      setLoading(true)
      setLoadError(null)
    }
    try {
      const response = await fetch("/api/admin/access-reminders", { cache: "no-store" })
      const data = (await response.json()) as { settings?: AccessReminderSettingsDto; error?: string }
      if (!response.ok) throw new Error(data.error ?? t("accessRemindersLoadError"))
      if (!data.settings) throw new Error(t("accessRemindersLoadError"))
      setSettings(data.settings)
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : t("accessRemindersLoadError"))
    } finally {
      setLoading(false)
    }
  }

  useAsyncEffect(() => {
    void loadSettings()
  }, [])

  async function putSettings(patch: Record<string, unknown>) {
    setBusy(true)
    setActionError(null)
    try {
      const response = await fetch("/api/admin/access-reminders", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      })
      const data = (await response.json()) as { settings?: AccessReminderSettingsDto; error?: string }
      if (!response.ok) throw new Error(data.error ?? t("accessRemindersError"))
      if (!data.settings) throw new Error(t("accessRemindersError"))
      setSettings(data.settings)
      setNotice(t("accessRemindersSaved"))
      return data.settings
    } finally {
      setBusy(false)
    }
  }

  async function handleEnabledChange(enabled: boolean) {
    if (!settings) return
    const previous = settings.enabled
    setSettings({ ...settings, enabled })
    try {
      await putSettings({ enabled })
    } catch (error) {
      setSettings({ ...settings, enabled: previous })
      setActionError(error instanceof Error ? error.message : t("accessRemindersError"))
    }
  }

  if (variant === "summary") {
    if (loading && !settings) {
      return (
        <p className="text-[13px] text-muted-foreground">{t("loading")}</p>
      )
    }
    if (loadError || !settings) {
      return null
    }
    return (
      <div className="grid gap-2 rounded-xl border border-[#e8e0d8] bg-[#faf8f6]/60 px-4 py-3">
        <p className="text-[13px] font-semibold text-foreground">{t("accessRemindersWorkspaceTitle")}</p>
        <p className="text-[12px] text-muted-foreground">
          {settings.enabled ? t("accessRemindersOn") : t("accessRemindersOff")}
          {" · "}
          {t("accessRemindersEligibleAfter", {
            date: formatEligibleAfter(settings.eligibleAfter, locale),
          })}
        </p>
        {usersSettingsHref ? (
          <a href={usersSettingsHref} className="text-[12px] font-medium text-primary hover:underline">
            {t("integrationsAccessRemindersEditOnUsers")}
          </a>
        ) : null}
      </div>
    )
  }

  return (
    <>
      <section className={cn(adminSectionCardClass, "overflow-hidden")}>
        <div className="flex flex-wrap items-center gap-3 border-b border-[#e8e0d8] bg-[#faf8f6] px-5 py-3.5">
          <span className={adminIconBoxClass("brand")} aria-hidden="true">
            <BellIcon className="size-[18px]" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold text-foreground">{t("accessRemindersWorkspaceTitle")}</h2>
            <p className="mt-0.5 text-[13px] text-muted-foreground">{t("accessRemindersHint")}</p>
          </div>
          <Button
            type="button"
            variant="outline"
            className={cn("h-9 gap-1.5 px-3 text-[13px]", adminOutlineButtonClass)}
            disabled={loading || !settings || busy}
            onClick={() => setDialogOpen(true)}
          >
            <Settings2Icon className="size-3.5" aria-hidden />
            {t("accessRemindersSettingsButton")}
          </Button>
        </div>
        <div className="px-5 py-4">
          {loadError ? (
            <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-800" role="alert">
              {loadError}
            </p>
          ) : loading || !settings ? (
            <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
              <Loader2Icon className="size-4 animate-spin" aria-hidden />
              {t("loading")}
            </div>
          ) : (
            <>
              {actionError ? (
                <p
                  className="mb-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-800"
                  role="alert"
                >
                  {actionError}
                </p>
              ) : null}
              {notice ? (
                <p
                  className="mb-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-[13px] text-emerald-800"
                  role="status"
                >
                  {notice}
                </p>
              ) : null}
              <div className="flex flex-wrap items-center gap-3">
                <WorkspaceReminderToggle
                  checked={settings.enabled}
                  disabled={busy}
                  onChange={(enabled) => void handleEnabledChange(enabled)}
                  label={t("accessRemindersWorkspaceTitle")}
                />
                <span className="text-[14px] font-medium text-foreground">
                  {settings.enabled ? t("accessRemindersOn") : t("accessRemindersOff")}
                </span>
              </div>
              <p className="mt-3 text-[12px] text-muted-foreground">
                {t("accessRemindersEligibleAfter", {
                  date: formatEligibleAfter(settings.eligibleAfter, locale),
                })}
              </p>
            </>
          )}
        </div>
      </section>

      {dialogOpen && settings ? (
        <AccessRemindersSettingsDialog
          initial={settings}
          busy={busy}
          onClose={() => setDialogOpen(false)}
          onSave={async (patch) => {
            await putSettings(patch)
          }}
        />
      ) : null}
    </>
  )
}
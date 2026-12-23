"use client"

import { useId, useState } from "react"

import { AdminSwitch } from "@/components/admin/AdminSwitch"
import {
  adminFieldClass,
  adminOutlineButtonClass,
  adminSectionCardClass,
} from "@/components/admin/admin-ui-styles"
import { TimePill } from "@/components/follow-up/TimePill"
import { useLanguage } from "@/components/i18n/LanguageProvider"
import { Button } from "@/components/ui/button"
import { useActiveOrganization } from "@/hooks/useActiveOrganization"
import {
  DEFAULT_LIMITS,
  formatDuration,
  HOUR_MS,
  LIMIT_KEYS,
  limitHours,
  type FollowUpLimits,
  type LimitKey,
} from "@/lib/follow-up/rules"
import {
  areRecipientsValid,
  splitRecipients,
  type FollowUpSettings,
  type FollowUpSettingsInput,
} from "@/lib/follow-up/settings"
import type { MessageKey } from "@/lib/i18n"
import { leadStatusLabelKey } from "@/lib/lead-sheet/lead-labels"
import { getLeadStatusCellClass, type LeadStatusId } from "@/lib/leads"
import { useAsyncEffect } from "@/lib/react/use-async-effect"
import { cn } from "cn"

type Unit = "hours" | "days"
type LimitDraft = { value: string; unit: Unit }

type Draft = {
  showTime: boolean
  showPage: boolean
  reminders: boolean
  recipients: string
  hour: number
  limits: Record<LimitKey, LimitDraft>
}

const LIMIT_LABELS: Record<LimitKey, MessageKey> = {
  new_waiting_call: leadStatusLabelKey("new_waiting_call"),
  calls: "followUpLimitCalls",
  client_waiting_on_us: leadStatusLabelKey("client_waiting_on_us"),
  waiting_on_client: leadStatusLabelKey("waiting_on_client"),
  awaiting_proposal: leadStatusLabelKey("awaiting_proposal"),
  proposal_sent: leadStatusLabelKey("proposal_sent"),
}

const PREVIEW: { status: LeadStatusId; hours: number }[] = [
  { status: "new_waiting_call", hours: 32 },
  { status: "call_1", hours: 9 },
  { status: "awaiting_proposal", hours: 124 },
  { status: "waiting_on_client", hours: 104 },
]

/** 48 hours or more in whole days reads best as days; the rest stays in hours. */
function limitDraft(hours: number | null, key: LimitKey): LimitDraft {
  if (hours === null) return { value: "", unit: (DEFAULT_LIMITS[key] ?? 0) > 48 ? "days" : "hours" }
  return hours > 48 && hours % 24 === 0
    ? { value: String(hours / 24), unit: "days" }
    : { value: String(hours), unit: "hours" }
}

function limitDrafts(limits: FollowUpLimits): Draft["limits"] {
  return Object.fromEntries(
    LIMIT_KEYS.map((key) => [key, limitDraft(limits[key], key)])
  ) as Draft["limits"]
}

function toDraft(settings: FollowUpSettings): Draft {
  return {
    showTime: settings.showTimeInStatus,
    showPage: settings.showFollowUpPage,
    reminders: settings.reminderEnabled,
    recipients: settings.reminderRecipients.join(", "),
    hour: settings.reminderHour,
    limits: limitDrafts(settings.limits),
  }
}

/** Hours, null for "never", or undefined when the text is not a usable number. */
function draftHours({ value, unit }: LimitDraft): number | null | undefined {
  const text = value.trim()
  if (!text) return null
  if (!/^\d{1,3}$/.test(text) || Number(text) < 1) return undefined
  return Number(text) * (unit === "days" ? 24 : 1)
}

export function AdminClientFollowUpPanel({ slug }: { slug: string }) {
  const { locale, t } = useLanguage()
  const { organization, reload } = useActiveOrganization()
  const id = useId()
  const [saved, setSaved] = useState<Draft | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState<"saved" | "error" | null>(null)
  const path = `/api/admin/organizations/${encodeURIComponent(slug)}/follow-up`

  useAsyncEffect(
    async (signal) => {
      try {
        const response = await fetch(path, { cache: "no-store" })
        if (!response.ok) throw new Error("load failed")
        const { settings } = (await response.json()) as { settings: FollowUpSettings }
        if (signal.cancelled) return
        setSaved(toDraft(settings))
        setDraft(toDraft(settings))
      } catch {
        if (!signal.cancelled) setLoadError(true)
      }
    },
    [path]
  )

  if (loadError) {
    return <p className="text-sm text-danger-foreground">{t("followUpLoadError")}</p>
  }
  if (!draft || !saved) {
    return <div className="skeleton-shimmer h-96 rounded-2xl" aria-hidden="true" />
  }

  const change = (patch: Partial<Draft>) => {
    setNotice(null)
    setDraft({ ...draft, ...patch })
  }
  const changeLimit = (key: LimitKey, patch: Partial<LimitDraft>) =>
    change({ limits: { ...draft.limits, [key]: { ...draft.limits[key], ...patch } } })

  const hours = Object.fromEntries(
    LIMIT_KEYS.map((key) => [key, draftHours(draft.limits[key])])
  ) as Record<LimitKey, number | null | undefined>
  const badLimit = LIMIT_KEYS.some((key) => hours[key] === undefined)
  const recipients = splitRecipients(draft.recipients)
  const remindersOn = draft.showTime && draft.reminders
  const badRecipients = !areRecipientsValid(recipients) || (remindersOn && recipients.length === 0)
  const changed = JSON.stringify(draft) !== JSON.stringify(saved)

  // While a limit is being typed, the preview shows that row as "never".
  const previewLimits = Object.fromEntries(
    LIMIT_KEYS.map((key) => [key, hours[key] ?? null])
  ) as FollowUpLimits

  async function save() {
    if (!draft) return
    const body: FollowUpSettingsInput = {
      showTimeInStatus: draft.showTime,
      showFollowUpPage: draft.showPage,
      reminderEnabled: draft.reminders,
      reminderRecipients: recipients,
      reminderHour: draft.hour,
      limits: previewLimits,
    }
    setSaving(true)
    setNotice(null)
    try {
      const response = await fetch(path, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      })
      if (!response.ok) throw new Error("save failed")
      const { settings } = (await response.json()) as { settings: FollowUpSettings }
      setSaved(toDraft(settings))
      setDraft(toDraft(settings))
      setNotice("saved")
      if (organization?.slug === slug) void reload({ silent: true })
    } catch {
      setNotice("error")
    } finally {
      setSaving(false)
    }
  }

  const status = badLimit
    ? t("followUpBadLimit")
    : badRecipients
      ? t("followUpBadRecipients")
      : notice === "error"
        ? t("followUpSaveError")
        : changed
          ? t("followUpUnsaved")
          : notice === "saved"
            ? t("followUpSaved")
            : null

  const switches = [
    { key: "showTime", label: "followUpShowTime", disabled: false },
    { key: "showPage", label: "followUpShowPage", disabled: !draft.showTime },
    { key: "reminders", label: "followUpSendReminders", disabled: !draft.showTime },
  ] as const

  return (
    <form
      className="grid w-full gap-5 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center"
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
    >
      <h1 className="text-2xl font-medium tracking-tight sm:text-3xl">{t("clientNavFollowUp")}</h1>

      <div className="grid gap-5 lg:col-span-2 lg:grid-cols-2">
        <section className={cn(adminSectionCardClass, "px-5 py-2")}>
          <div className="divide-y divide-[#efe7de]">
            {switches.map((item) => (
              <div key={item.key} className="flex min-h-14 items-center justify-between gap-5">
                <span className="text-[15px] font-medium">{t(item.label)}</span>
                <AdminSwitch
                  checked={draft[item.key] && !item.disabled}
                  disabled={item.disabled || saving}
                  label={t(item.label)}
                  onChange={(next) => change({ [item.key]: next })}
                />
              </div>
            ))}
          </div>
          <fieldset
            disabled={!remindersOn || saving}
            className="grid min-w-0 gap-3 pb-3 disabled:opacity-50 sm:grid-cols-[minmax(0,1fr)_10rem]"
          >
            <label className="grid gap-1 text-sm">
              <span className="text-muted-foreground">{t("followUpReminderTo")}</span>
              <input
                type="text"
                inputMode="email"
                autoComplete="off"
                placeholder="anna@firma.dk, bo@firma.dk"
                value={draft.recipients}
                onChange={(event) => change({ recipients: event.target.value })}
                className={adminFieldClass}
              />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="text-muted-foreground">{t("followUpReminderTime")}</span>
              <select
                value={draft.hour}
                onChange={(event) => change({ hour: Number(event.target.value) })}
                className={adminFieldClass}
              >
                {Array.from({ length: 24 }, (_, hour) => (
                  <option key={hour} value={hour}>
                    {`${String(hour).padStart(2, "0")}:00`}
                  </option>
                ))}
              </select>
            </label>
          </fieldset>
        </section>

        <section className={cn(adminSectionCardClass, "p-5")}>
          <h2 className="text-base font-semibold">{t("followUpPreviewTitle")}</h2>
          <div className="mt-3 overflow-hidden rounded-xl" aria-live="polite">
            <div className="flex flex-wrap gap-x-5 gap-y-1 bg-[#2b150a] px-3.5 py-2.5 text-sm text-white/75">
              <span>{t("navDashboard")}</span>
              <span className="text-white">{t("navLeads")}</span>
              {draft.showTime && draft.showPage ? <span>{t("navFollowUp")}</span> : null}
              <span>{t("navCustomers")}</span>
            </div>
            {PREVIEW.map((row) => {
              const limit = limitHours(row.status, previewLimits)
              return (
                <div
                  key={row.status}
                  className={cn(
                    "flex min-h-11 items-center justify-between gap-2 border-t border-white px-3.5 text-sm font-semibold",
                    getLeadStatusCellClass(row.status)
                  )}
                >
                  {t(leadStatusLabelKey(row.status))}
                  {draft.showTime ? (
                    <TimePill overdue={limit !== null && row.hours > limit}>
                      {formatDuration(row.hours * HOUR_MS, locale, "short")}
                    </TimePill>
                  ) : null}
                </div>
              )
            })}
          </div>
        </section>

        <fieldset
          disabled={!draft.showTime || saving}
          className={cn(adminSectionCardClass, "min-w-0 p-5 disabled:opacity-50 lg:col-span-2")}
        >
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-base font-semibold">{t("followUpLimitsTitle")}</h2>
            <Button
              type="button"
              variant="outline"
              className={adminOutlineButtonClass}
              onClick={() => change({ limits: limitDrafts(DEFAULT_LIMITS) })}
            >
              {t("followUpUseDefaults")}
            </Button>
          </div>
          <div className="mt-4 grid gap-x-8 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
            {LIMIT_KEYS.map((key) => {
              const label = t(LIMIT_LABELS[key])
              const limit = draft.limits[key]
              return (
                <div key={key} className="grid grid-cols-[minmax(0,1fr)_7rem] gap-x-2 gap-y-1.5">
                  <label htmlFor={`${id}-${key}`} className="col-span-2 text-sm font-medium">
                    {label}
                  </label>
                  <input
                    id={`${id}-${key}`}
                    inputMode="numeric"
                    maxLength={3}
                    value={limit.value}
                    placeholder={t("followUpLimitNever")}
                    aria-invalid={hours[key] === undefined}
                    onChange={(event) => changeLimit(key, { value: event.target.value })}
                    className={cn(adminFieldClass, "tabular-nums aria-invalid:border-red-500")}
                  />
                  <select
                    value={limit.unit}
                    aria-label={t("followUpUnitFor", { status: label })}
                    onChange={(event) => changeLimit(key, { unit: event.target.value as Unit })}
                    className={adminFieldClass}
                  >
                    <option value="hours">{t("followUpHours")}</option>
                    <option value="days">{t("followUpDays")}</option>
                  </select>
                </div>
              )
            })}
          </div>
        </fieldset>
      </div>

      {/* Beside the title on a wide screen, pinned to the bottom on a phone. */}
      <div
        className={cn(
          adminSectionCardClass,
          "sticky bottom-4 z-10 flex flex-wrap items-center gap-2.5 px-4 py-3",
          "lg:static lg:col-start-2 lg:row-start-1 lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none"
        )}
      >
        <span
          role="status"
          className={cn(
            "text-sm empty:hidden",
            badLimit || badRecipients || notice === "error"
              ? "text-danger-foreground"
              : "text-muted-foreground"
          )}
        >
          {status}
        </span>
        <Button
          type="button"
          variant="outline"
          className={cn(adminOutlineButtonClass, "ml-auto")}
          disabled={!changed || saving}
          onClick={() => {
            setNotice(null)
            setDraft(saved)
          }}
        >
          {t("followUpCancel")}
        </Button>
        <Button type="submit" disabled={!changed || badLimit || badRecipients || saving}>
          {t(saving ? "followUpSaving" : "followUpSave")}
        </Button>
      </div>
    </form>
  )
}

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

const LIMIT_ROWS: Record<LimitKey, { labelKey: MessageKey; hintKey?: MessageKey }> = {
  new_waiting_call: { labelKey: leadStatusLabelKey("new_waiting_call"), hintKey: "followUpLimitNewHint" },
  calls: { labelKey: "followUpLimitCalls", hintKey: "followUpLimitCallsHint" },
  client_waiting_on_us: { labelKey: leadStatusLabelKey("client_waiting_on_us") },
  waiting_on_client: { labelKey: leadStatusLabelKey("waiting_on_client") },
  awaiting_proposal: {
    labelKey: leadStatusLabelKey("awaiting_proposal"),
    hintKey: "followUpLimitProposalHint",
  },
  proposal_sent: { labelKey: leadStatusLabelKey("proposal_sent"), hintKey: "followUpLimitSentHint" },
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
          : t(notice === "saved" ? "followUpSaved" : "followUpNoChanges")

  const switches = [
    { key: "showTime", label: "followUpShowTime", hint: "followUpShowTimeHint", disabled: false },
    { key: "showPage", label: "followUpShowPage", hint: "followUpShowPageHint", disabled: !draft.showTime },
    { key: "reminders", label: "followUpSendReminders", hint: "followUpSendRemindersHint", disabled: !draft.showTime },
  ] as const

  return (
    <form
      className="mx-auto flex w-full max-w-6xl flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
    >
      <header>
        <h1 className="text-2xl font-medium tracking-tight sm:text-3xl">{t("clientNavFollowUp")}</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{t("followUpAdminDescription")}</p>
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="grid gap-6">
          <section className={cn(adminSectionCardClass, "p-5")}>
            <h2 className="text-base font-semibold">{t("followUpSeesTitle")}</h2>
            <div className="mt-1 divide-y divide-[#efe7de]">
              {switches.map((item) => (
                <div key={item.key} className="flex items-center justify-between gap-5 py-3.5">
                  <div>
                    <p className="text-sm font-semibold">{t(item.label)}</p>
                    <p className="text-sm text-muted-foreground">{t(item.hint)}</p>
                  </div>
                  <AdminSwitch
                    checked={draft[item.key] && !item.disabled}
                    disabled={item.disabled || saving}
                    label={t(item.label)}
                    onChange={(next) => change({ [item.key]: next })}
                  />
                </div>
              ))}
            </div>
          </section>

          <fieldset
            disabled={!draft.showTime || saving}
            className={cn(adminSectionCardClass, "min-w-0 p-5 disabled:opacity-50")}
          >
            <h2 className="text-base font-semibold">{t("followUpLimitsTitle")}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{t("followUpLimitsHint")}</p>
            <div className="mt-3 divide-y divide-[#efe7de] border-t border-[#efe7de]">
              {LIMIT_KEYS.map((key) => {
                const row = LIMIT_ROWS[key]
                const limit = draft.limits[key]
                return (
                  <div
                    key={key}
                    className="grid grid-cols-[minmax(0,1fr)_4.5rem_6.5rem] items-center gap-2.5 py-2"
                  >
                    <label htmlFor={`${id}-${key}`} className="text-sm font-medium">
                      {t(row.labelKey)}
                      {row.hintKey ? (
                        <span className="block text-xs font-normal text-muted-foreground">
                          {t(row.hintKey)}
                        </span>
                      ) : null}
                    </label>
                    <input
                      id={`${id}-${key}`}
                      inputMode="numeric"
                      maxLength={3}
                      value={limit.value}
                      placeholder={t("followUpLimitNever")}
                      aria-invalid={hours[key] === undefined}
                      onChange={(event) => changeLimit(key, { value: event.target.value })}
                      className={cn(
                        adminFieldClass,
                        "px-2 text-right tabular-nums aria-invalid:border-red-500"
                      )}
                    />
                    <select
                      value={limit.unit}
                      aria-label={t("followUpUnitFor", { status: t(row.labelKey) })}
                      onChange={(event) => changeLimit(key, { unit: event.target.value as Unit })}
                      className={cn(adminFieldClass, "px-2")}
                    >
                      <option value="hours">{t("followUpHours")}</option>
                      <option value="days">{t("followUpDays")}</option>
                    </select>
                  </div>
                )
              })}
            </div>
            <Button
              type="button"
              variant="outline"
              className={cn(adminOutlineButtonClass, "mt-3")}
              onClick={() => change({ limits: limitDrafts(DEFAULT_LIMITS) })}
            >
              {t("followUpUseDefaults")}
            </Button>
          </fieldset>

          <fieldset
            disabled={!remindersOn || saving}
            className={cn(adminSectionCardClass, "min-w-0 p-5 disabled:opacity-50")}
          >
            <h2 className="text-base font-semibold">{t("followUpReminderTitle")}</h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,1fr)_10rem]">
              <label className="grid content-start gap-1 text-sm">
                <span className="text-muted-foreground">{t("followUpReminderTo")}</span>
                <input
                  type="text"
                  inputMode="email"
                  autoComplete="off"
                  value={draft.recipients}
                  onChange={(event) => change({ recipients: event.target.value })}
                  className={adminFieldClass}
                />
                <span className="text-xs text-muted-foreground">{t("followUpReminderToHint")}</span>
              </label>
              <label className="grid content-start gap-1 text-sm">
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
            </div>
          </fieldset>
        </div>

        <div className="grid gap-6">
          <section className={cn(adminSectionCardClass, "p-5")}>
            <h2 className="text-base font-semibold">{t("followUpPreviewTitle")}</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {t(
                !draft.showTime
                  ? "followUpPreviewOff"
                  : draft.showPage
                    ? "followUpPreviewPage"
                    : "followUpPreviewNoPage"
              )}
            </p>
            <div className="mt-4 overflow-hidden rounded-xl" aria-live="polite">
              <div className="flex flex-wrap gap-x-4 gap-y-1 bg-[#2b150a] px-3.5 py-2.5 text-sm text-white/75">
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
          <section className={cn(adminSectionCardClass, "p-5")}>
            <h2 className="text-base font-semibold">{t("followUpAlwaysSavedTitle")}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{t("followUpAlwaysSavedText")}</p>
          </section>
        </div>
      </div>

      <div
        className={cn(
          adminSectionCardClass,
          "sticky bottom-4 z-10 flex flex-wrap items-center gap-2.5 px-5 py-3.5"
        )}
      >
        <Button type="submit" disabled={!changed || badLimit || badRecipients || saving}>
          {t(saving ? "followUpSaving" : "followUpSave")}
        </Button>
        <Button
          type="button"
          variant="outline"
          className={adminOutlineButtonClass}
          disabled={!changed || saving}
          onClick={() => {
            setNotice(null)
            setDraft(saved)
          }}
        >
          {t("followUpCancel")}
        </Button>
        <span
          role="status"
          className={cn(
            "text-sm",
            badLimit || badRecipients || notice === "error"
              ? "text-danger-foreground"
              : "text-muted-foreground"
          )}
        >
          {status}
        </span>
      </div>
    </form>
  )
}

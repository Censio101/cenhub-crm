"use client"

import { useMemo, useState } from "react"

import { TableSkeleton } from "@/components/admin/AdminLoading"
import { AccessLogEventCount, LogStatusBar } from "@/components/admin/LogStatusBar"
import { adminOutlineButtonClass, adminSectionCardClass } from "@/components/admin/admin-ui-styles"
import { useLanguage } from "@/components/i18n/LanguageProvider"
import type { SheetFilterChip } from "@/components/leads/LeadSheetActiveFilters"
import {
  LEAD_CHANGE_NO_PERSON,
  type LeadChangeLogPerson,
  type LeadChangeLogRow,
} from "@/lib/admin/lead-change-log"
import { ACCESS_LOG_TIMEZONE, type AccessRange } from "@/lib/admin/access-log"
import type { LeadAuditAction } from "@/lib/db/lead-audit-repository"
import type { MessageKey } from "@/lib/i18n"
import {
  builtinColumnLabelKey,
  leadSegmentLabelKey,
  leadStatusLabelKey,
} from "@/lib/lead-sheet/lead-labels"
import { BUILTIN_COLUMN_KEYS, type BuiltinColumnKey } from "@/lib/lead-sheet/types"
import { isLeadSegmentId, isLeadStatusId } from "@/lib/leads"
import { useAsyncEffect } from "@/lib/react/use-async-effect"
import { cn } from "cn"
import { useDelayedSkeleton } from "@/hooks/useDelayedSkeleton"

type LeadChangeLogResponse = {
  events: LeadChangeLogRow[]
  total: number
  page: number
  pageSize: number
  people: LeadChangeLogPerson[]
  fieldLabels: Record<string, string>
}

const RANGES: { id: Exclude<AccessRange, "custom">; labelKey: MessageKey }[] = [
  { id: "today", labelKey: "accessLogRangeToday" },
  { id: "7d", labelKey: "accessLogRange7" },
  { id: "30d", labelKey: "accessLogRange30" },
  { id: "all", labelKey: "accessLogRangeAll" },
]

const ACTIONS: { id: LeadAuditAction; labelKey: MessageKey }[] = [
  { id: "created", labelKey: "leadLogActionCreated" },
  { id: "updated", labelKey: "leadLogActionUpdated" },
  { id: "soft_deleted", labelKey: "leadLogActionDeleted" },
  { id: "restored", labelKey: "leadLogActionRestored" },
  { id: "hard_deleted", labelKey: "leadLogActionHardDeleted" },
]

const pillSelectClass =
  "h-9 rounded-full border border-[#d3c3b2] bg-white px-3 text-sm text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"

const CHANGES_SHOWN = 3

/** Uploaded images are stored as `<organization id>/<lead id>/<field>/<file>`. */
const UPLOADED_IMAGE_PATH = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[^/]+\/[^/]+$/i

function actionLabelKey(action: LeadAuditAction): MessageKey {
  return ACTIONS.find((item) => item.id === action)?.labelKey ?? "leadLogActionUpdated"
}

function actionPillClass(action: LeadAuditAction): string {
  if (action === "created") return "bg-emerald-100 text-emerald-950"
  if (action === "updated") return "bg-[#efe6dc] text-[#3f342c]"
  if (action === "restored") return "bg-sky-100 text-sky-950"
  return "bg-red-100 text-red-950"
}

function roleLabelKey(role: string | null): MessageKey | null {
  if (role === "censio_admin") return "accessLogRoleCensioAdmin"
  if (role === "client_admin") return "accessLogRoleClientAdmin"
  if (role === "client_user") return "accessLogRoleClientUser"
  return null
}

function sourceLabelKey(source: LeadChangeLogRow["source"]): MessageKey {
  if (source === "webhook") return "leadLogSourceWebhook"
  if (source === "meta") return "leadLogSourceMeta"
  if (source === "import") return "leadLogSourceImport"
  return "leadLogSourceSystem"
}

function relativeTime(value: string, locale: string, now = Date.now()): string {
  const deltaSeconds = Math.round((new Date(value).getTime() - now) / 1000)
  const abs = Math.abs(deltaSeconds)
  const format = new Intl.RelativeTimeFormat(locale === "da" ? "da" : "en", { numeric: "auto" })
  if (abs < 60) return format.format(deltaSeconds, "second")
  if (abs < 3600) return format.format(Math.round(deltaSeconds / 60), "minute")
  if (abs < 86400) return format.format(Math.round(deltaSeconds / 3600), "hour")
  return format.format(Math.round(deltaSeconds / 86400), "day")
}

function isBuiltinKey(value: string): value is BuiltinColumnKey {
  return (BUILTIN_COLUMN_KEYS as readonly string[]).includes(value)
}

/** Lead changes for one client, shown under the sign-in log on the client's log page. */
export function LeadChangeLogSection({ clientSlug }: { clientSlug: string }) {
  const { locale, t } = useLanguage()
  const [range, setRange] = useState<AccessRange>("30d")
  const [fromDate, setFromDate] = useState("")
  const [toDate, setToDate] = useState("")
  const [customOpen, setCustomOpen] = useState(false)
  const [action, setAction] = useState<LeadAuditAction | "">("")
  const [person, setPerson] = useState("")
  const [query, setQuery] = useState("")
  const [includeOlder, setIncludeOlder] = useState(false)
  const [page, setPage] = useState(1)
  const [data, setData] = useState<LeadChangeLogResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const showSkeleton = useDelayedSkeleton(loading && data === null)

  useAsyncEffect(
    async (signal) => {
      const params = new URLSearchParams({ page: String(page) })
      if (fromDate || toDate) {
        if (fromDate) params.set("from", fromDate)
        if (toDate) params.set("to", toDate)
      } else {
        params.set("range", range === "custom" ? "30d" : range)
      }
      if (action) params.set("action", action)
      if (person) params.set("person", person)
      if (query.trim()) params.set("q", query.trim())
      if (includeOlder) params.set("older", "1")

      setLoading(true)
      setError(false)
      try {
        const response = await fetch(
          `/api/admin/organizations/${encodeURIComponent(clientSlug)}/activity-log?${params.toString()}`,
          { cache: "no-store" }
        )
        if (signal.cancelled) return
        if (!response.ok) throw new Error("load failed")
        setData((await response.json()) as LeadChangeLogResponse)
      } catch {
        if (signal.cancelled) return
        setError(true)
        setData(null)
      } finally {
        if (!signal.cancelled) setLoading(false)
      }
    },
    [action, clientSlug, fromDate, includeOlder, page, person, query, range, toDate]
  )

  const dateFormat = useMemo(
    () =>
      new Intl.DateTimeFormat(locale === "da" ? "da-DK" : "en-GB", {
        timeZone: ACCESS_LOG_TIMEZONE,
        dateStyle: "medium",
        timeStyle: "short",
      }),
    [locale]
  )
  const numberFormat = useMemo(
    () => new Intl.NumberFormat(locale === "da" ? "da-DK" : "en-GB"),
    [locale]
  )

  const people = data?.people ?? []
  const personLabel = (id: string) => {
    if (id === LEAD_CHANGE_NO_PERSON) return t("leadLogNoPerson")
    const match = people.find((item) => item.id === id)
    return match ? match.name || match.email || id : id
  }

  function fieldLabel(field: string): string {
    if (field.startsWith("custom:")) {
      const key = field.slice("custom:".length)
      return data?.fieldLabels[key] ?? key
    }
    if (field === "platform") return t("leadLogFieldPlatform")
    if (field === "time") return t("leadLogFieldTime")
    return isBuiltinKey(field) ? t(builtinColumnLabelKey(field)) : field
  }

  function valueLabel(field: string, value: unknown): string {
    if (value === null || value === undefined || value === "") return t("leadLogEmptyValue")
    if (Array.isArray(value)) return value.length > 0 ? value.join(", ") : t("leadLogEmptyValue")
    if (typeof value === "boolean") return value ? t("leadLogYes") : t("leadLogNo")
    if (typeof value === "number") return numberFormat.format(value)
    const text = String(value)
    if (field.startsWith("custom:") && UPLOADED_IMAGE_PATH.test(text)) return t("leadLogImage")
    if (field === "status" && isLeadStatusId(text)) return t(leadStatusLabelKey(text))
    if (field === "segment" && isLeadSegmentId(text)) return t(leadSegmentLabelKey(text))
    return text
  }

  const periodPhrase =
    fromDate || toDate
      ? t("accessLogPeriodRange")
      : range === "today"
        ? t("accessLogPeriodToday")
        : range === "7d"
          ? t("accessLogPeriod7")
          : range === "all"
            ? t("accessLogPeriodAll")
            : t("accessLogPeriod30")

  const hasNonDefaultFilters = Boolean(
    action ||
      person ||
      query.trim() ||
      includeOlder ||
      fromDate ||
      toDate ||
      (range !== "30d" && range !== "custom")
  )

  function resetPage() {
    setPage(1)
  }

  const chips: SheetFilterChip[] = []
  if (range !== "30d" && range !== "custom" && !fromDate && !toDate) {
    chips.push({
      key: "range",
      label: t(RANGES.find((item) => item.id === range)?.labelKey ?? "accessLogRange30"),
      onRemove: () => {
        setRange("30d")
        resetPage()
      },
    })
  }
  if (fromDate || toDate) {
    chips.push({
      key: "custom",
      label: [fromDate, toDate].filter(Boolean).join(" – "),
      onRemove: () => {
        setFromDate("")
        setToDate("")
        setRange("30d")
        resetPage()
      },
    })
  }
  if (person) {
    chips.push({
      key: "person",
      label: personLabel(person),
      onRemove: () => {
        setPerson("")
        resetPage()
      },
    })
  }
  if (action) {
    chips.push({
      key: "action",
      label: t(actionLabelKey(action)),
      onRemove: () => {
        setAction("")
        resetPage()
      },
    })
  }
  if (query.trim()) {
    chips.push({
      key: "q",
      label: query.trim(),
      onRemove: () => {
        setQuery("")
        resetPage()
      },
    })
  }

  function clearFilters() {
    setRange("30d")
    setFromDate("")
    setToDate("")
    setCustomOpen(false)
    setAction("")
    setPerson("")
    setQuery("")
    setIncludeOlder(false)
    resetPage()
  }

  function filterByPerson(row: LeadChangeLogRow) {
    const removedPerson = row.actorUserId ? "" : row.actorEmail || row.actorName || ""
    if (removedPerson) {
      // A removed user is no longer in the person list, so search for them instead.
      setPerson("")
      setQuery(removedPerson)
    } else {
      setPerson(row.actorUserId ?? LEAD_CHANGE_NO_PERSON)
    }
    resetPage()
  }

  const totalPages = Math.max(1, Math.ceil((data?.total ?? 0) / (data?.pageSize ?? 50)))

  return (
    <section className="flex flex-col gap-3" aria-labelledby="lead-change-log-title">
      <div>
        <h2 id="lead-change-log-title" className="text-lg font-medium tracking-tight">
          {t("leadLogTitle")}
        </h2>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{t("leadLogDescription")}</p>
      </div>

      <div className={adminSectionCardClass}>
        <div className="flex flex-col gap-3 p-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center">
            <input
              value={query}
              onChange={(input) => {
                setQuery(input.target.value)
                resetPage()
              }}
              placeholder={t("leadLogSearchPlaceholder")}
              className={cn(pillSelectClass, "w-full lg:w-56")}
            />
            <select
              value={person}
              onChange={(input) => {
                setPerson(input.target.value)
                resetPage()
              }}
              className={cn(pillSelectClass, "max-w-xs")}
              aria-label={t("leadLogPerson")}
            >
              <option value="">{t("leadLogAllPeople")}</option>
              {people.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name || item.email || item.id}
                </option>
              ))}
              <option value={LEAD_CHANGE_NO_PERSON}>{t("leadLogNoPerson")}</option>
            </select>
            <select
              value={action}
              onChange={(input) => {
                setAction(input.target.value as LeadAuditAction | "")
                resetPage()
              }}
              className={pillSelectClass}
              aria-label={t("leadLogAction")}
            >
              <option value="">{t("leadLogAllActions")}</option>
              {ACTIONS.map((item) => (
                <option key={item.id} value={item.id}>
                  {t(item.labelKey)}
                </option>
              ))}
            </select>
            <label className="flex items-center gap-2 text-sm text-foreground">
              <input
                type="checkbox"
                checked={includeOlder}
                onChange={(input) => {
                  setIncludeOlder(input.target.checked)
                  resetPage()
                }}
                className="size-4 accent-[var(--primary)]"
              />
              {t("leadLogShowOlder")}
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {RANGES.map((item) => (
              <button
                key={item.id}
                type="button"
                className={cn(
                  "rounded-full border px-3 py-1 text-sm",
                  range === item.id && !fromDate && !toDate
                    ? "border-primary bg-primary text-white"
                    : "border-[#d3c3b2] bg-white text-foreground"
                )}
                onClick={() => {
                  setRange(item.id)
                  setFromDate("")
                  setToDate("")
                  setCustomOpen(false)
                  resetPage()
                }}
              >
                {t(item.labelKey)}
              </button>
            ))}
            <button
              type="button"
              className={cn(
                "rounded-full border px-3 py-1 text-sm",
                customOpen || fromDate || toDate
                  ? "border-primary bg-primary text-white"
                  : "border-[#d3c3b2] bg-white text-foreground"
              )}
              onClick={() => {
                if (customOpen && !fromDate && !toDate) setRange("30d")
                if (!customOpen) setRange("custom")
                setCustomOpen((open) => !open)
              }}
            >
              {t("accessLogCustomRange")}
            </button>
            <AccessLogEventCount count={data?.total ?? null} isLoading={loading && data !== null} />
          </div>
          {customOpen ? (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#e8e0d8] bg-[#faf8f6] p-3">
              <label className="flex items-center gap-1.5 text-sm">
                <span>{t("accessLogFrom")}</span>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(input) => {
                    setFromDate(input.target.value)
                    setRange("custom")
                    resetPage()
                  }}
                  className={pillSelectClass}
                />
              </label>
              <label className="flex items-center gap-1.5 text-sm">
                <span>{t("accessLogTo")}</span>
                <input
                  type="date"
                  value={toDate}
                  onChange={(input) => {
                    setToDate(input.target.value)
                    setRange("custom")
                    resetPage()
                  }}
                  className={pillSelectClass}
                />
              </label>
              <button
                type="button"
                className="text-sm font-medium text-primary"
                onClick={() => {
                  setFromDate("")
                  setToDate("")
                  setRange("30d")
                  setCustomOpen(false)
                  resetPage()
                }}
              >
                {t("accessLogClear")}
              </button>
            </div>
          ) : null}
          <LogStatusBar chips={chips} showClear={hasNonDefaultFilters} onClear={clearFilters} />
        </div>

        {error ? (
          <p className="border-t border-[#e8e0d8] px-4 py-8 text-center text-sm text-muted-foreground">
            {t("leadLogLoadError")}
          </p>
        ) : showSkeleton ? (
          <div className="overflow-hidden border-t border-[#e8e0d8]">
            <table className="w-full">
              <tbody>
                <TableSkeleton rows={6} columns={5} />
              </tbody>
            </table>
          </div>
        ) : data && !loading && data.events.length === 0 ? (
          <p className="border-t border-[#e8e0d8] px-4 py-8 text-center text-sm text-muted-foreground">
            {t("leadLogEmpty", { period: periodPhrase })}
          </p>
        ) : (
          <>
            <div className={cn("grid gap-3 p-4 md:hidden", loading && "opacity-50")}>
              {data?.events.map((row) => (
                <ChangeCard
                  key={row.id}
                  row={row}
                  locale={locale}
                  dateLabel={dateFormat.format(new Date(row.createdAt))}
                  fieldLabel={fieldLabel}
                  valueLabel={valueLabel}
                  onFilterPerson={() => filterByPerson(row)}
                />
              ))}
            </div>
            <div className={cn("hidden overflow-auto md:block", loading && "opacity-50")}>
              <table className="w-full min-w-[48rem] text-left text-sm">
                <thead className="border-t border-[#e8e0d8] text-xs tracking-wide text-muted-foreground uppercase">
                  <tr>
                    <th className="px-4 py-3 font-medium">{t("accessLogWhen")}</th>
                    <th className="px-4 py-3 font-medium">{t("leadLogPerson")}</th>
                    <th className="px-4 py-3 font-medium">{t("leadLogLead")}</th>
                    <th className="px-4 py-3 font-medium">{t("leadLogAction")}</th>
                    <th className="px-4 py-3 font-medium">{t("leadLogChanges")}</th>
                  </tr>
                </thead>
                <tbody>
                  {data?.events.map((row) => (
                    <tr key={row.id} className="border-t border-[#efe7df] align-top">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div>{dateFormat.format(new Date(row.createdAt))}</div>
                        <div className="text-xs text-muted-foreground">
                          {relativeTime(row.createdAt, locale)}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <PersonCell row={row} onFilter={() => filterByPerson(row)} />
                      </td>
                      <td className="px-4 py-3">
                        <LeadCell row={row} />
                      </td>
                      <td className="px-4 py-3">
                        <ActionPill action={row.action} />
                      </td>
                      <td className="px-4 py-3">
                        <ChangeLines row={row} fieldLabel={fieldLabel} valueLabel={valueLabel} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        <div className="flex min-h-14 items-center justify-between gap-3 border-t border-[#efe7df] px-4 py-3">
          <p className="text-sm text-muted-foreground">{t("accessLogPage", { page })}</p>
          <div className="flex gap-2">
            <button
              type="button"
              className={cn(adminOutlineButtonClass, "rounded-lg px-3 py-1.5 text-sm")}
              disabled={page <= 1 || loading || !data}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
            >
              {t("accessLogPrevious")}
            </button>
            <button
              type="button"
              className={cn(adminOutlineButtonClass, "rounded-lg px-3 py-1.5 text-sm")}
              disabled={!data || page >= totalPages || loading}
              onClick={() => setPage((current) => current + 1)}
            >
              {t("accessLogNext")}
            </button>
          </div>
        </div>
      </div>
    </section>
  )
}

/** Name, email and phone as they were at the time, so a deleted lead can still be identified. */
function LeadCell({ row }: { row: LeadChangeLogRow }) {
  const { t } = useLanguage()
  const email = row.leadEmail?.trim()
  const phone = row.leadPhone?.trim()
  return (
    <div>
      <div className="font-medium">{row.leadName?.trim() || t("leadLogUnnamedLead")}</div>
      {email ? <div className="text-muted-foreground">{email}</div> : null}
      {phone ? <div className="text-muted-foreground">{phone}</div> : null}
    </div>
  )
}

function ActionPill({ action }: { action: LeadAuditAction }) {
  const { t } = useLanguage()
  return (
    <span
      className={cn(
        "inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium",
        actionPillClass(action)
      )}
    >
      {t(actionLabelKey(action))}
    </span>
  )
}

function PersonCell({ row, onFilter }: { row: LeadChangeLogRow; onFilter: () => void }) {
  const { t } = useLanguage()
  if (!row.actorUserId && !row.actorName && !row.actorEmail) {
    // Edits made in the app before the person was recorded.
    if (row.source === "api") {
      return <span className="text-muted-foreground">{t("leadLogPersonNotRecorded")}</span>
    }
    return (
      <button
        type="button"
        className="cursor-pointer text-left text-muted-foreground underline-offset-2 hover:text-primary hover:underline"
        title={t("accessLogFilterPerson")}
        onClick={onFilter}
      >
        {t(sourceLabelKey(row.source))}
      </button>
    )
  }
  const name = row.actorName?.trim() ?? ""
  const roleKey = roleLabelKey(row.actorRole)
  return (
    <div>
      <button
        type="button"
        className="cursor-pointer text-left font-medium underline-offset-2 hover:text-primary hover:underline"
        title={t("accessLogFilterPerson")}
        onClick={onFilter}
      >
        {name || row.actorEmail || t("accessLogRemovedUser")}
      </button>
      {name && row.actorEmail ? (
        <div className="text-muted-foreground">{row.actorEmail}</div>
      ) : null}
      {roleKey ? (
        <span
          className={cn(
            "mt-1 inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium",
            row.actorRole === "censio_admin" && "bg-orange-100 text-[#9a3412]",
            row.actorRole === "client_admin" && "bg-[#efe6dc] text-[#3f342c]",
            row.actorRole === "client_user" && "border border-[#3f342c] bg-white text-[#3f342c]"
          )}
        >
          {t(roleKey)}
        </span>
      ) : null}
    </div>
  )
}

function ChangeLines({
  row,
  fieldLabel,
  valueLabel,
}: {
  row: LeadChangeLogRow
  fieldLabel: (field: string) => string
  valueLabel: (field: string, value: unknown) => string
}) {
  const { t } = useLanguage()
  const [expanded, setExpanded] = useState(false)

  if (row.action === "created") {
    return (
      <span className="text-muted-foreground">
        {t(row.source === "api" ? "leadLogAddedManually" : sourceLabelKey(row.source))}
      </span>
    )
  }
  if (row.action !== "updated") return <span className="text-muted-foreground">—</span>
  if (row.changes === null) {
    return <span className="text-muted-foreground">{t("leadLogNoDetails")}</span>
  }

  const shown = expanded ? row.changes : row.changes.slice(0, CHANGES_SHOWN)
  const hidden = row.changes.length - shown.length
  return (
    <div className="grid gap-0.5">
      {shown.map((change) => (
        <div key={change.field}>
          <span className="text-muted-foreground">{fieldLabel(change.field)}: </span>
          <span>{valueLabel(change.field, change.from)}</span>
          <span className="text-muted-foreground"> → </span>
          <span className="font-medium">{valueLabel(change.field, change.to)}</span>
        </div>
      ))}
      {hidden > 0 || expanded ? (
        <button
          type="button"
          className="w-fit text-xs font-medium text-primary"
          onClick={() => setExpanded((open) => !open)}
        >
          {expanded ? t("leadLogShowLess") : t("leadLogShowAll", { count: row.changes.length })}
        </button>
      ) : null}
    </div>
  )
}

function ChangeCard({
  row,
  locale,
  dateLabel,
  fieldLabel,
  valueLabel,
  onFilterPerson,
}: {
  row: LeadChangeLogRow
  locale: string
  dateLabel: string
  fieldLabel: (field: string) => string
  valueLabel: (field: string, value: unknown) => string
  onFilterPerson: () => void
}) {
  const { t } = useLanguage()
  return (
    <article className="rounded-xl border border-[#e8e0d8] bg-white p-3">
      <p className="text-sm font-medium">{dateLabel}</p>
      <p className="text-xs text-muted-foreground">{relativeTime(row.createdAt, locale)}</p>
      <div className="mt-2">
        <PersonCell row={row} onFilter={onFilterPerson} />
      </div>
      <div className="mt-2 text-sm">
        <LeadCell row={row} />
      </div>
      <div className="mt-2">
        <ActionPill action={row.action} />
      </div>
      <div className="mt-2 text-sm">
        <ChangeLines row={row} fieldLabel={fieldLabel} valueLabel={valueLabel} />
      </div>
    </article>
  )
}

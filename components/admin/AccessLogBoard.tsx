"use client"

import { useMemo, useState } from "react"
import { InfoIcon } from "lucide-react"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"

import { adminOutlineButtonClass, adminSectionCardClass } from "@/components/admin/admin-ui-styles"
import type { SheetFilterChip } from "@/components/leads/LeadSheetActiveFilters"
import { useLanguage } from "@/components/i18n/LanguageProvider"
import { useAdminOrganizationList } from "@/hooks/useAdminOrganizationList"
import { ACCESS_LOG_TIMEZONE, type AccessEventName, type AccessRange } from "@/lib/admin/access-log"
import type {
  AccessEventRow,
  AccessLogSummary,
  AccessLogWorkspaceSummary,
} from "@/lib/admin/access-log-store"
import { formatClientDisplayName } from "@/lib/admin/format-client-display-name"
import type { MessageKey } from "@/lib/i18n"
import { cn } from "cn"
import { useAsyncEffect } from "@/lib/react/use-async-effect"

type Audience = "clients" | "admins"

type AccessLogResponse = {
  events: AccessEventRow[]
  page: number
  pageSize: number
  total: number
  summary: AccessLogSummary | null
  workspaceSummary: AccessLogWorkspaceSummary | null
}

const RANGES: { id: Exclude<AccessRange, "custom">; labelKey: MessageKey }[] = [
  { id: "today", labelKey: "accessLogRangeToday" },
  { id: "7d", labelKey: "accessLogRange7" },
  { id: "30d", labelKey: "accessLogRange30" },
  { id: "all", labelKey: "accessLogRangeAll" },
]

const pillSelectClass =
  "h-9 rounded-full border border-[#d3c3b2] bg-white px-3 text-sm text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"

function roleLabelKey(role: string): MessageKey {
  if (role === "censio_admin") return "accessLogRoleCensioAdmin"
  if (role === "client_admin") return "accessLogRoleClientAdmin"
  return "accessLogRoleClientUser"
}

function relativeTime(value: string, locale: string, now = Date.now()): string {
  const deltaSeconds = Math.round((new Date(value).getTime() - now) / 1000)
  const abs = Math.abs(deltaSeconds)
  const format = new Intl.RelativeTimeFormat(locale === "da" ? "da" : "en", { numeric: "auto" })
  if (abs < 60) return format.format(Math.round(deltaSeconds / 1), "second")
  if (abs < 3600) return format.format(Math.round(deltaSeconds / 60), "minute")
  if (abs < 86400) return format.format(Math.round(deltaSeconds / 3600), "hour")
  return format.format(Math.round(deltaSeconds / 86400), "day")
}

export function AccessLogBoard({
  clientSlug = null,
  showAudienceTabs = false,
}: {
  /** When set, the board is locked to this client and hides the client filter. */
  clientSlug?: string | null
  showAudienceTabs?: boolean
}) {
  const { locale, t } = useLanguage()
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const { pickerOrganizations } = useAdminOrganizationList()
  const audience: Audience =
    showAudienceTabs && searchParams.get("tab") === "admins" ? "admins" : "clients"
  const [range, setRange] = useState<AccessRange>("30d")
  const [fromDate, setFromDate] = useState("")
  const [toDate, setToDate] = useState("")
  const [event, setEvent] = useState<AccessEventName | "">("")
  const [query, setQuery] = useState("")
  const [clientFilter, setClientFilter] = useState("")
  const [hidePreview, setHidePreview] = useState(true)
  const [customOpen, setCustomOpen] = useState(false)
  const [page, setPage] = useState(1)
  const [data, setData] = useState<AccessLogResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [exporting, setExporting] = useState(false)

  const lockedSlug = clientSlug
  const activeClient = lockedSlug || (audience === "clients" ? clientFilter : "")

  function selectAudience(next: Audience) {
    if (!showAudienceTabs) return
    const params = new URLSearchParams(searchParams.toString())
    if (next === "admins") params.set("tab", "admins")
    else params.delete("tab")
    const queryString = params.toString()
    router.replace(queryString ? `${pathname}?${queryString}` : pathname, { scroll: false })
    setPage(1)
    setClientFilter("")
  }

  useAsyncEffect(async (signal) => {
    const params = new URLSearchParams()
    params.set("page", String(page))
    if (fromDate || toDate) {
      if (fromDate) params.set("from", fromDate)
      if (toDate) params.set("to", toDate)
    } else {
      params.set("range", range === "custom" ? "30d" : range)
    }
    if (event) params.set("event", event)
    if (query.trim()) params.set("q", query.trim())
    if (!hidePreview) params.set("preview", "1")

    const path = lockedSlug
      ? `/api/admin/organizations/${encodeURIComponent(lockedSlug)}/access-log`
      : "/api/admin/access-log"

    if (!lockedSlug) {
      params.set("audience", audience)
      if (audience === "clients" && clientFilter) params.set("client", clientFilter)
    }

    setLoading(true)
    setError(false)
    try {
      const response = await fetch(`${path}?${params.toString()}`, { cache: "no-store" })
      if (signal.cancelled) return
      if (!response.ok) throw new Error("load failed")
      setData((await response.json()) as AccessLogResponse)
    } catch {
      if (signal.cancelled) return
      setError(true)
      setData(null)
    } finally {
      if (!signal.cancelled) setLoading(false)
    }
  }, [activeClient, audience, clientFilter, event, fromDate, hidePreview, lockedSlug, page, query, range, toDate])

  const dateFormat = useMemo(
    () =>
      new Intl.DateTimeFormat(locale === "da" ? "da-DK" : "en-GB", {
        timeZone: ACCESS_LOG_TIMEZONE,
        dateStyle: "medium",
        timeStyle: "short",
      }),
    [locale]
  )

  const showClientColumn = !lockedSlug && audience === "clients"
  const summary = data?.summary ?? null
  const workspaceSummary = !lockedSlug && audience === "clients" ? (data?.workspaceSummary ?? null) : null
  const usersSlug = lockedSlug || clientFilter
  const totalPages = Math.max(1, Math.ceil((data?.total ?? 0) / (data?.pageSize ?? 50)))
  const periodPhrase =
    fromDate || toDate
      ? [fromDate, toDate].filter(Boolean).join(" – ")
      : range === "today"
        ? t("accessLogPeriodToday")
        : range === "7d"
          ? t("accessLogPeriod7")
          : range === "all"
            ? t("accessLogPeriodAll")
            : t("accessLogPeriod30")
  const hasNonDefaultFilters = Boolean(
    event || query.trim() || clientFilter || fromDate || toDate || (range !== "30d" && range !== "custom")
  )

  const chips: SheetFilterChip[] = []
  if (range !== "30d" && range !== "custom" && !fromDate && !toDate) {
    chips.push({
      key: "range",
      label: t(RANGES.find((item) => item.id === range)?.labelKey ?? "accessLogRange30"),
      onRemove: () => {
        setRange("30d")
        setPage(1)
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
        setPage(1)
      },
    })
  }
  if (event) {
    chips.push({
      key: "event",
      label: t(event === "login" ? "accessLogEventLogin" : "accessLogEventLogout"),
      onRemove: () => {
        setEvent("")
        setPage(1)
      },
    })
  }
  if (query.trim()) {
    chips.push({
      key: "q",
      label: query.trim(),
      onRemove: () => {
        setQuery("")
        setPage(1)
      },
    })
  }
  if (!lockedSlug && audience === "clients" && clientFilter) {
    const name = pickerOrganizations.find((item) => item.slug === clientFilter)?.name ?? clientFilter
    chips.push({
      key: "client",
      label: formatClientDisplayName(name),
      onRemove: () => {
        setClientFilter("")
        setPage(1)
      },
    })
  }
  function clearFilters() {
    setRange("30d")
    setFromDate("")
    setToDate("")
    setEvent("")
    setQuery("")
    setClientFilter("")
    setHidePreview(true)
    setCustomOpen(false)
    setPage(1)
  }

  async function exportCsv() {
    const params = new URLSearchParams()
    params.set("format", "csv")
    if (fromDate || toDate) {
      if (fromDate) params.set("from", fromDate)
      if (toDate) params.set("to", toDate)
    } else {
      params.set("range", range === "custom" ? "30d" : range)
    }
    if (event) params.set("event", event)
    if (query.trim()) params.set("q", query.trim())
    if (!hidePreview) params.set("preview", "1")
    const path = lockedSlug
      ? `/api/admin/organizations/${encodeURIComponent(lockedSlug)}/access-log`
      : "/api/admin/access-log"
    if (!lockedSlug) {
      params.set("audience", audience)
      if (audience === "clients" && clientFilter) params.set("client", clientFilter)
    }
    setExporting(true)
    try {
      const response = await fetch(`${path}?${params.toString()}`)
      if (!response.ok) return
      const blob = await response.blob()
      const url = URL.createObjectURL(blob)
      const link = document.createElement("a")
      link.href = url
      link.download = "access-log.csv"
      link.click()
      URL.revokeObjectURL(url)
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <header className="flex flex-col gap-4">
        <div>
          <h1 className="text-2xl font-medium tracking-tight sm:text-3xl">{t("accessLogTitle")}</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{t("accessLogDescription")}</p>
        </div>
        {showAudienceTabs ? (
          <div className="flex w-fit gap-1 rounded-xl bg-[#f3ece4] p-1">
            {(["clients", "admins"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                className={cn(
                  "rounded-lg px-3 py-1.5 text-sm font-medium",
                  audience === tab ? "bg-white text-foreground shadow-sm" : "text-muted-foreground"
                )}
                onClick={() => selectAudience(tab)}
              >
                {t(tab === "clients" ? "accessLogClientsTab" : "accessLogAdminsTab")}
              </button>
            ))}
          </div>
        ) : null}
      </header>

      {summary ? (
        <AccessLogSummaryCards
          summary={summary}
          usersSlug={usersSlug}
          formatWhen={(value) => dateFormat.format(new Date(value))}
        />
      ) : null}
      {workspaceSummary ? <WorkspaceSummaryCards summary={workspaceSummary} /> : null}

      <section className={adminSectionCardClass}>
        <div className="flex flex-col gap-3 p-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center">
            <input
              value={query}
              onChange={(input) => {
                setQuery(input.target.value)
                setPage(1)
              }}
              placeholder={t("accessLogSearchPlaceholder")}
              className={cn(pillSelectClass, "w-full lg:w-56")}
            />
            <select
              value={event}
              onChange={(input) => {
                setEvent(input.target.value as AccessEventName | "")
                setPage(1)
              }}
              className={pillSelectClass}
              aria-label={t("accessLogEvent")}
            >
              <option value="">{t("accessLogEventAll")}</option>
              <option value="login">{t("accessLogEventLogin")}</option>
              <option value="logout">{t("accessLogEventLogout")}</option>
            </select>
            {!lockedSlug && audience === "clients" ? (
              <select
                value={clientFilter}
                onChange={(input) => {
                  setClientFilter(input.target.value)
                  setPage(1)
                }}
                className={cn(pillSelectClass, "max-w-xs")}
                aria-label={t("accessLogClient")}
              >
                <option value="">{t("accessLogAllClients")}</option>
                {pickerOrganizations.map((organization) => (
                  <option key={organization.id} value={organization.slug}>
                    {formatClientDisplayName(organization.name)}
                  </option>
                ))}
              </select>
            ) : null}
            <label className="inline-flex h-9 items-center gap-2 rounded-full border border-[#d3c3b2] bg-white px-3 text-sm">
              <input
                type="checkbox"
                checked={!hidePreview}
                onChange={(input) => {
                  setHidePreview(!input.target.checked)
                  setPage(1)
                }}
              />
              {t("accessLogIncludePreview")}
            </label>
            <button
              type="button"
              className={cn(adminOutlineButtonClass, "h-9 rounded-full px-3 text-sm")}
              disabled={exporting}
              onClick={() => void exportCsv()}
            >
              {t("accessLogExport")}
            </button>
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
                  setPage(1)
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
                    setPage(1)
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
                    setPage(1)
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
                  setPage(1)
                }}
              >
                {t("accessLogClear")}
              </button>
            </div>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            {data && !loading ? (
              <p className="text-sm text-muted-foreground">{t("accessLogEventCount", { count: data.total })}</p>
            ) : null}
            {chips.map((chip) => (
              <button
                key={chip.key}
                type="button"
                onClick={chip.onRemove}
                className="inline-flex h-7 items-center gap-1 rounded-full border border-primary/25 bg-[#fff1e6] px-2 text-xs font-medium text-[#9a3412]"
              >
                {chip.label}
                <span aria-hidden="true">×</span>
              </button>
            ))}
            {hasNonDefaultFilters ? (
              <button type="button" className="text-sm font-medium text-primary" onClick={clearFilters}>
                {t("accessLogClear")}
              </button>
            ) : null}
          </div>
        </div>

        {data && !loading && data.events.length === 0 ? (
          <div className="border-t border-[#e8e0d8] px-4 py-10 text-sm text-muted-foreground">
            {hidePreview && !hasNonDefaultFilters && audience === "clients" ? (
              <>
                <p>{t("accessLogEmptyHidden")}</p>
                <button
                  type="button"
                  className="mt-2 font-medium text-primary"
                  onClick={() => {
                    setHidePreview(false)
                    setPage(1)
                  }}
                >
                  {t("accessLogIncludePreview")}
                </button>
              </>
            ) : (
              <>
                <p>{t("accessLogEmpty", { period: periodPhrase })}</p>
                {hasNonDefaultFilters ? (
                  <button type="button" className="mt-2 font-medium text-primary" onClick={clearFilters}>
                    {t("accessLogClear")}
                  </button>
                ) : null}
              </>
            )}
          </div>
        ) : null}

        <div className={cn("max-h-[32rem] overflow-auto", data && !loading && data.events.length === 0 && "hidden")}>
          <div className="grid gap-3 p-4 md:hidden">
            {loading
              ? Array.from({ length: 4 }, (_, index) => (
                  <div key={index} className="h-24 animate-pulse rounded-xl bg-[#f3ece4]" />
                ))
              : data?.events.map((row) => (
                  <EventCard
                    key={row.id}
                    row={row}
                    locale={locale}
                    showClient={showClientColumn}
                    dateLabel={dateFormat.format(new Date(row.createdAt))}
                    onFilterPerson={() => {
                      const name = row.fullName?.trim() || row.email || ""
                      setQuery(name)
                      setPage(1)
                    }}
                  />
                ))}
          </div>
          <table className="hidden w-full min-w-[40rem] text-left text-sm md:table">
            <thead className="border-t border-[#e8e0d8] text-xs tracking-wide text-muted-foreground uppercase">
              <tr>
                <th className="sticky top-0 z-10 bg-white px-4 py-3 font-medium">{t("accessLogWhen")}</th>
                <th className="sticky top-0 z-10 bg-white px-4 py-3 font-medium">{t("accessLogPerson")}</th>
                <th className="sticky top-0 z-10 bg-white px-4 py-3 font-medium">{t("accessLogRole")}</th>
                <th className="sticky top-0 z-10 bg-white px-4 py-3 font-medium">
                  <span className="inline-flex items-center gap-1">
                    {t("accessLogEvent")}
                    <button
                      type="button"
                      className="group relative normal-case"
                      aria-label={t("accessLogLogoutHint")}
                    >
                      <InfoIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
                      <span className="pointer-events-none absolute top-5 left-0 z-10 hidden w-56 rounded-lg border border-[#e8e0d8] bg-white p-2 text-left text-xs font-normal tracking-normal text-foreground normal-case shadow-md group-hover:block">
                        {t("accessLogLogoutHint")}
                      </span>
                    </button>
                  </span>
                </th>
                {showClientColumn ? (
                  <th className="sticky top-0 z-10 bg-white px-4 py-3 font-medium">{t("accessLogClient")}</th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <SkeletonRows columns={showClientColumn ? 5 : 4} />
              ) : error ? (
                <tr>
                  <td colSpan={showClientColumn ? 5 : 4} className="px-4 py-10 text-sm text-destructive">
                    {t("accessLogLoadError")}
                  </td>
                </tr>
              ) : (
                data?.events.map((row) => {
                  const name = row.fullName?.trim() ?? ""
                  const removed = !name && !row.email
                  const label = removed ? t("accessLogRemovedUser") : name || row.email || ""
                  return (
                    <tr key={row.id} className="border-t border-[#efe7df] hover:bg-[#faf8f6]">
                      <td className="px-4 py-3 whitespace-nowrap" title={row.createdAt}>
                        <div>{dateFormat.format(new Date(row.createdAt))}</div>
                        <div className="text-xs text-muted-foreground">{relativeTime(row.createdAt, locale)}</div>
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          className="cursor-pointer text-left font-medium underline-offset-2 hover:text-primary hover:underline"
                          title={t("accessLogFilterPerson")}
                          onClick={() => {
                            setQuery(name || row.email || "")
                            setPage(1)
                          }}
                        >
                          {label}
                        </button>
                        {row.preview ? (
                          <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-950">
                            {t("accessLogPreview")}
                          </span>
                        ) : null}
                        {name && row.email ? <div className="text-muted-foreground">{row.email}</div> : null}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={cn(
                            "inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium",
                            row.role === "censio_admin" && "bg-orange-100 text-[#9a3412]",
                            row.role === "client_admin" && "bg-[#efe6dc] text-[#3f342c]",
                            row.role === "client_user" && "border border-[#3f342c] bg-white text-[#3f342c]"
                          )}
                        >
                          {t(roleLabelKey(row.role))}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={cn(
                            "inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium",
                            row.event === "login" ? "bg-emerald-100 text-emerald-950" : "bg-[#efe8e0] text-[#3f342c]"
                          )}
                        >
                          {t(row.event === "login" ? "accessLogEventLogin" : "accessLogEventLogout")}
                        </span>
                      </td>
                      {showClientColumn ? (
                        <td className="px-4 py-3">
                          {row.organizationSlug ? (
                            <Link
                              href={`/admin/clients/${row.organizationSlug}/access-log`}
                              className="cursor-pointer underline-offset-2 hover:text-primary hover:underline"
                            >
                              {row.organizationName ? formatClientDisplayName(row.organizationName) : row.organizationSlug}
                            </Link>
                          ) : (
                            "—"
                          )}
                        </td>
                      ) : null}
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>

        {data && data.total > data.pageSize ? (
          <div className="flex items-center justify-between gap-3 border-t border-[#efe7df] px-4 py-3">
            <p className="text-sm text-muted-foreground">{t("accessLogPage", { page })}</p>
            <div className="flex gap-2">
              <button
                type="button"
                className={cn(adminOutlineButtonClass, "rounded-lg px-3 py-1.5 text-sm")}
                disabled={page <= 1 || loading}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
              >
                {t("accessLogPrevious")}
              </button>
              <button
                type="button"
                className={cn(adminOutlineButtonClass, "rounded-lg px-3 py-1.5 text-sm")}
                disabled={page >= totalPages || loading}
                onClick={() => setPage((current) => current + 1)}
              >
                {t("accessLogNext")}
              </button>
            </div>
          </div>
        ) : null}
      </section>
    </div>
  )
}

function EventCard({
  row,
  locale,
  showClient,
  dateLabel,
  onFilterPerson,
}: {
  row: AccessEventRow
  locale: string
  showClient: boolean
  dateLabel: string
  onFilterPerson: () => void
}) {
  const { t } = useLanguage()
  const name = row.fullName?.trim() ?? ""
  const removed = !name && !row.email
  const label = removed ? t("accessLogRemovedUser") : name || row.email || ""
  return (
    <article className="rounded-xl border border-[#e8e0d8] bg-white p-3">
      <p className="text-sm font-medium">{dateLabel}</p>
      <p className="text-xs text-muted-foreground">{relativeTime(row.createdAt, locale)}</p>
      <button
        type="button"
        className="mt-2 cursor-pointer text-left font-medium underline-offset-2 hover:text-primary hover:underline"
        title={t("accessLogFilterPerson")}
        onClick={onFilterPerson}
      >
        {label}
      </button>
      {row.preview ? (
        <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-950">
          {t("accessLogPreview")}
        </span>
      ) : null}
      <div className="mt-2 flex flex-wrap gap-2">
        <span
          className={cn(
            "inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium",
            row.role === "censio_admin" && "bg-orange-100 text-[#9a3412]",
            row.role === "client_admin" && "bg-[#efe6dc] text-[#3f342c]",
            row.role === "client_user" && "border border-[#3f342c] bg-white text-[#3f342c]"
          )}
        >
          {t(roleLabelKey(row.role))}
        </span>
        <span
          className={cn(
            "inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium",
            row.event === "login" ? "bg-emerald-100 text-emerald-950" : "bg-[#efe8e0] text-[#3f342c]"
          )}
        >
          {t(row.event === "login" ? "accessLogEventLogin" : "accessLogEventLogout")}
        </span>
      </div>
      {showClient && row.organizationSlug ? (
        <Link
          href={`/admin/clients/${row.organizationSlug}/access-log`}
          className="mt-2 inline-block cursor-pointer text-sm underline-offset-2 hover:text-primary hover:underline"
        >
          {row.organizationName ? formatClientDisplayName(row.organizationName) : row.organizationSlug}
        </Link>
      ) : null}
    </article>
  )
}

function SkeletonRows({ columns }: { columns: number }) {
  return (
    <>
      {Array.from({ length: 6 }, (_, row) => (
        <tr key={row} className="border-t border-[#efe7df]">
          {Array.from({ length: columns }, (_, column) => (
            <td key={column} className="px-4 py-3">
              <div className="h-4 w-24 animate-pulse rounded bg-[#f3ece4]" />
            </td>
          ))}
        </tr>
      ))}
    </>
  )
}

function AccessLogSummaryCards({
  summary,
  usersSlug,
  formatWhen,
}: {
  summary: AccessLogSummary
  usersSlug: string | null
  formatWhen: (value: string) => string
}) {
  const { t } = useLanguage()
  const shown = summary.neverSignedIn.slice(0, 5)
  const extra = Math.max(0, summary.neverSignedInTotal - shown.length)
  const usersHref = usersSlug ? `/admin/clients/${usersSlug}/users` : null
  return (
    <div className="grid gap-3 md:grid-cols-3">
      <article className={cn(adminSectionCardClass, "p-4")}>
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{t("accessLogLastSignIn")}</p>
        <p className="mt-2 text-lg font-medium">
          {summary.lastSignInAt ? formatWhen(summary.lastSignInAt) : t("accessLogLastSignInEmpty")}
        </p>
      </article>
      <article className={cn(adminSectionCardClass, "p-4")}>
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{t("accessLogSignIns30")}</p>
        <p className="mt-2 text-lg font-medium">{summary.signInsLast30Days}</p>
      </article>
      <article className={cn(adminSectionCardClass, "p-4")}>
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{t("accessLogNeverSignedIn")}</p>
        {shown.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">{t("accessLogNeverEmpty")}</p>
        ) : (
          <ul className="mt-2 grid gap-1 text-sm">
            {shown.map((person) => (
              <li key={person.id}>
                {usersHref ? (
                  <Link href={usersHref} className="font-medium hover:text-primary">
                    {person.fullName?.trim() || person.email}
                  </Link>
                ) : (
                  <span className="font-medium">{person.fullName?.trim() || person.email}</span>
                )}
                {person.fullName && person.email ? (
                  <span className="text-muted-foreground"> · {person.email}</span>
                ) : null}
              </li>
            ))}
            {extra > 0 ? <li className="text-muted-foreground">{t("accessLogMore", { count: extra })}</li> : null}
          </ul>
        )}
      </article>
    </div>
  )
}

function WorkspaceSummaryCards({ summary }: { summary: AccessLogWorkspaceSummary }) {
  const { t } = useLanguage()
  const cards = [
    { label: t("accessLogSignIns30"), value: String(summary.signInsLast30Days) },
    { label: t("accessLogActiveClients"), value: String(summary.activeClients) },
    { label: t("accessLogNeverSignedInCount"), value: String(summary.neverSignedInTotal) },
  ]
  return (
    <div className="grid gap-3 md:grid-cols-3">
      {cards.map((card) => (
        <article key={card.label} className={cn(adminSectionCardClass, "p-4")}>
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{card.label}</p>
          <p className="mt-2 text-lg font-medium">{card.value}</p>
        </article>
      ))}
    </div>
  )
}

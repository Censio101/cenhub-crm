"use client"

import { useCallback, useEffect, useState, type ReactNode } from "react"
import Link from "next/link"
import { notFound } from "next/navigation"

import { AdminClientRouteGate } from "@/components/admin/AdminClientRouteGate"
import { ClientCorePageShell } from "@/components/client/ClientCorePageShell"
import { useClientNavigation } from "@/components/client/ClientNavigationProvider"
import { LoadErrorNotice } from "@/components/client/LoadErrorNotice"
import { LeadTimePill } from "@/components/follow-up/LeadTimePill"
import { useLanguage } from "@/components/i18n/LanguageProvider"
import { useActiveOrganization } from "@/hooks/useActiveOrganization"
import { useLeadsLiveSync } from "@/hooks/useLeadsLiveSync"
import { clientApiFetch } from "@/lib/data/client-api-fetch"
import { formatDuration, limitHours } from "@/lib/follow-up/rules"
import type { ClientFollowUp } from "@/lib/follow-up/settings"
import { compareFirstCalls, type FollowUpPageData } from "@/lib/follow-up/stats"
import { leadStatusLabelKey } from "@/lib/lead-sheet/lead-labels"
import { getLeadStatusCellClass, type LeadStatusId } from "@/lib/leads"
import { formatCurrencyDKK } from "@/lib/performance/format"
import { cn } from "cn"

/** The order a lead normally moves through. */
const TIMED_STATUSES: readonly LeadStatusId[] = [
  "new_waiting_call",
  "call_1",
  "call_2",
  "call_3",
  "call_4",
  "call_5",
  "client_waiting_on_us",
  "waiting_on_client",
  "awaiting_proposal",
  "proposal_sent",
]

type Loaded = { slug: string; data: FollowUpPageData | null; missing: boolean }

export function FollowUpBoard() {
  const { t } = useLanguage()
  const { organization, sessionReady } = useActiveOrganization()
  const { markWorkspaceWarm } = useClientNavigation()
  const slug = organization?.slug ?? null
  const [loaded, setLoaded] = useState<Loaded | null>(null)

  const load = useCallback(async () => {
    if (!slug) return
    try {
      const response = await clientApiFetch("/api/follow-up", { cache: "no-store" })
      if (response.status === 404) {
        setLoaded({ slug, data: null, missing: true })
        return
      }
      if (!response.ok) throw new Error("load failed")
      const data = (await response.json()) as FollowUpPageData
      setLoaded({ slug, data, missing: false })
    } catch {
      // Keep the numbers already on screen when a refresh fails.
      setLoaded((current) =>
        current?.slug === slug && current.data ? current : { slug, data: null, missing: false }
      )
    }
  }, [slug])

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") void load()
    }
    refresh()
    document.addEventListener("visibilitychange", refresh)
    return () => document.removeEventListener("visibilitychange", refresh)
  }, [load])

  useLeadsLiveSync(organization?.id, sessionReady && slug !== null, () => void load())

  // Never show one client's numbers while another client loads.
  const current = loaded?.slug === slug ? loaded : null
  useEffect(() => {
    if (current?.data) markWorkspaceWarm()
  }, [current?.data, markWorkspaceWarm])

  if (current?.missing) notFound()

  return (
    <AdminClientRouteGate>
      <ClientCorePageShell
        header={
          <h1 className="text-xl font-medium tracking-tight sm:text-2xl">{t("navFollowUp")}</h1>
        }
      >
        {!current ? (
          <div className="skeleton-shimmer h-[32rem] rounded-2xl" aria-hidden="true" />
        ) : current.data && organization?.followUp ? (
          <FollowUpContent data={current.data} followUp={organization.followUp} />
        ) : (
          <LoadErrorNotice message={t("followUpPageLoadError")} onRetry={() => void load()} />
        )}
      </ClientCorePageShell>
    </AdminClientRouteGate>
  )
}

function FollowUpContent({ data, followUp }: { data: FollowUpPageData; followUp: ClientFollowUp }) {
  const { locale, t } = useLanguage()
  const { overdue, overdueCount, stats } = data
  const time = (seconds: number) => formatDuration(seconds * 1000, locale)

  // Every status is listed, also the ones no lead has finished yet.
  const averages = TIMED_STATUSES.map((status) => {
    const limit = limitHours(status, followUp.limits)
    return {
      status,
      seconds: stats.statusSeconds[status] ?? null,
      limitSeconds: limit === null ? null : limit * 3600,
    }
  })
  const longest = Math.max(
    1,
    ...averages.map((row) => Math.max(row.seconds ?? 0, row.limitSeconds ?? 0))
  )
  const firstCalls = compareFirstCalls(stats)

  return (
    <div className="dashboard-card overflow-hidden">
      <dl className="grid grid-cols-2 border-b border-border sm:grid-cols-4">
        <Figure label={t("followUpOverdueNow")} className={overdueCount > 0 ? "text-[#8f1414]" : ""}>
          {overdueCount}
        </Figure>
        <Figure label={t("followUpFirstCall")}>
          {stats.firstCallMedianSeconds === null ? null : time(stats.firstCallMedianSeconds)}
        </Figure>
        <Figure label={t("followUpStepAverage")}>
          {stats.stepAverageSeconds === null ? null : time(stats.stepAverageSeconds)}
        </Figure>
        <Figure label={t("followUpLeadToWon")}>
          {stats.wonAverageSeconds === null ? null : time(stats.wonAverageSeconds)}
        </Figure>
      </dl>

      {firstCalls ? (
        <section className="grid items-center gap-x-12 gap-y-5 bg-[#2b150a] p-5 text-white sm:p-7 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
          <div>
            <h2 className="text-xl leading-snug font-semibold sm:text-2xl">
              {t(firstCalls.wonSooner ? "followUpWonSooner" : "followUpFirstCallSpeed")}
            </h2>
            <p className="mt-1.5 text-sm text-white/75">
              {t("followUpFirstCallBasis", {
                won: stats.wonFirstCall.leads,
                lost: stats.lostFirstCall.leads,
              })}
            </p>
          </div>
          <div className="grid gap-3">
            {(["won", "lost"] as const).map((status) => (
              <div
                key={status}
                className="grid grid-cols-[3.5rem_minmax(0,1fr)_6rem] items-center gap-3"
              >
                <span className="font-medium">{t(status === "won" ? "followUpWon" : "followUpLost")}</span>
                <span className="h-7 overflow-hidden rounded-md bg-white/10" aria-hidden="true">
                  <span
                    className={cn("block h-full rounded-md", getLeadStatusCellClass(status))}
                    style={{
                      width: `${(firstCalls[status] / Math.max(firstCalls.won, firstCalls.lost, 1)) * 100}%`,
                    }}
                  />
                </span>
                <span className="text-right text-xl font-semibold whitespace-nowrap tabular-nums sm:text-2xl">
                  {time(firstCalls[status])}
                </span>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <div className="grid md:grid-cols-2 md:divide-x md:divide-border">
        <section className="min-w-0 p-5">
          <h2 className="text-base font-semibold">{t("followUpAverageTitle")}</h2>
          <p className="mt-1 mb-3 text-sm text-muted-foreground">
            {t(stats.stepAverageSeconds === null ? "followUpCollecting" : "followUpAverageHint")}
          </p>
          <div className="grid gap-1">
            {averages.map((row) => (
              <Bar
                key={row.status}
                label={t(leadStatusLabelKey(row.status))}
                status={row.status}
                share={(row.seconds ?? 0) / longest}
                mark={row.limitSeconds === null ? null : row.limitSeconds / longest}
                value={row.seconds === null ? null : time(row.seconds)}
              />
            ))}
          </div>
        </section>

        <section className="min-w-0 border-t border-border p-5 md:border-t-0">
          <h2 className="text-base font-semibold">{t("followUpCallFirst")}</h2>
          {overdue.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">{t("followUpNothingOverdue")}</p>
          ) : (
            <>
              <ul className="mt-1 divide-y divide-border">
                {overdue.map((lead) => (
                  <li key={lead.id} className="flex min-h-13 items-center justify-between gap-3 py-2">
                    <span className="min-w-0">
                      <span className="block truncate text-[15px] font-medium">
                        {lead.fullName || t("followUpUnnamedLead")}
                      </span>
                      <span className="block text-sm text-muted-foreground">
                        {t(leadStatusLabelKey(lead.status))}
                        {lead.salesPrice === null ? null : `, ${formatCurrencyDKK(lead.salesPrice)}`}
                      </span>
                    </span>
                    <LeadTimePill lead={lead} style="long" />
                  </li>
                ))}
              </ul>
              {overdueCount > overdue.length ? (
                <Link
                  href="/leads?overdue=1"
                  className="mt-3 inline-flex min-h-11 items-center text-sm font-medium text-primary underline-offset-4 hover:underline"
                >
                  {t("followUpSeeAllOverdue", { count: overdueCount })}
                </Link>
              ) : null}
            </>
          )}
        </section>
      </div>
    </div>
  )
}

function Figure({
  label,
  className,
  children,
}: {
  label: string
  className?: string
  /** Null when there is not enough data yet; never shown as 0. */
  children: ReactNode
}) {
  const { t } = useLanguage()
  return (
    <div className="flex flex-col-reverse justify-end p-3.5 sm:p-5">
      <dt className="text-[13px] leading-snug text-muted-foreground sm:text-sm">{label}</dt>
      <dd
        className={cn(
          "font-semibold tabular-nums",
          children === null ? "text-lg text-muted-foreground sm:text-2xl" : "text-xl sm:text-4xl",
          className
        )}
      >
        {children ?? t("followUpNoneYet")}
      </dd>
    </div>
  )
}

function Bar({
  label,
  status,
  share,
  mark,
  value,
}: {
  label: string
  status: LeadStatusId
  share: number
  /** Where the client's limit is, or null without one. */
  mark: number | null
  /** Null when no lead has finished this status yet. */
  value: string | null
}) {
  const { t } = useLanguage()
  return (
    <div className="grid min-h-9 grid-cols-[7.5rem_minmax(0,1fr)_4.5rem] items-center gap-2.5 text-sm sm:grid-cols-[9.5rem_minmax(0,1fr)_4.5rem]">
      <span className="leading-tight">{label}</span>
      <span className="relative h-4.5 rounded bg-[#f3ebe3]" aria-hidden="true">
        <span
          className={cn("absolute inset-y-0 left-0 rounded", getLeadStatusCellClass(status))}
          style={{ width: `${Math.min(1, share) * 100}%` }}
        />
        {mark === null ? null : (
          <span
            className="absolute -inset-y-1 w-0.5 bg-foreground"
            style={{ left: `min(${Math.min(1, mark) * 100}%, calc(100% - 2px))` }}
          />
        )}
      </span>
      {value === null ? (
        <span className="text-right text-muted-foreground">
          <span aria-hidden="true">–</span>
          <span className="sr-only">{t("followUpNoneYet")}</span>
        </span>
      ) : (
        <span className="text-right font-semibold tabular-nums">{value}</span>
      )}
    </div>
  )
}

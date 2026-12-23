"use client"

import { useMemo, useState } from "react"

import { useLanguage } from "@/components/i18n/LanguageProvider"
import { useNow } from "@/hooks/useNow"
import { clientApiFetch } from "@/lib/data/client-api-fetch"
import { describeStatusHistory, type StatusStep } from "@/lib/follow-up/history"
import { formatDuration } from "@/lib/follow-up/rules"
import { leadStatusLabelKey } from "@/lib/lead-sheet/lead-labels"
import { getLeadStatusCellClass } from "@/lib/leads"
import { LEAD_TIMEZONE } from "@/lib/leads/lead-datetime"
import { useAsyncEffect } from "@/lib/react/use-async-effect"
import { cn } from "cn"

const TOTAL_KEYS = {
  sinceCameIn: "followUpSinceCameIn",
  sinceTracking: "followUpSinceTracking",
  closedAfter: "followUpClosedAfter",
} as const

/** Total time, a coloured bar, and every status with its date and length, newest first. */
export function LeadStatusHistory({
  leadId,
  overdue = false,
}: {
  leadId: string
  /** Marks the current status red, like the pill it was opened from. */
  overdue?: boolean
}) {
  const { locale, t } = useLanguage()
  const now = useNow()
  const [steps, setSteps] = useState<StatusStep[] | null>(null)
  const [failed, setFailed] = useState(false)

  useAsyncEffect(
    async (signal) => {
      try {
        const response = await clientApiFetch(`/api/leads/${leadId}/status-history`, {
          cache: "no-store",
        })
        if (!response.ok) throw new Error("load failed")
        const data = (await response.json()) as { steps: StatusStep[] }
        if (!signal.cancelled) setSteps(data.steps)
      } catch {
        if (!signal.cancelled) setFailed(true)
      }
    },
    [leadId]
  )

  const dateFormat = useMemo(
    () =>
      new Intl.DateTimeFormat(locale === "da" ? "da-DK" : "en-GB", {
        timeZone: LEAD_TIMEZONE,
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      }),
    [locale]
  )

  if (failed) return <p className="text-sm text-muted-foreground">{t("followUpHistoryError")}</p>
  if (!steps) return <div className="skeleton-shimmer h-24 rounded-md" aria-hidden="true" />

  const { items, total } = describeStatusHistory(steps, now)
  return (
    <div>
      {total ? (
        <p className="text-[13px] text-muted-foreground">
          {t(TOTAL_KEYS[total.kind], { time: formatDuration(total.ms, locale) })}
        </p>
      ) : null}
      <div className="my-2.5 flex h-3.5 gap-0.5 overflow-hidden rounded" aria-hidden="true">
        {items.map((item) => (
          <span
            key={item.at}
            className={cn("min-w-1", getLeadStatusCellClass(item.status))}
            // A closed status has no length, so it only gets the minimum width.
            style={{ flexGrow: Math.max(item.durationMs ?? 0, 1), flexBasis: 0 }}
          />
        ))}
      </div>
      <ol className="grid gap-2.5">
        {[...items].reverse().map((item) => (
          <li
            key={item.at}
            className="grid grid-cols-[0.75rem_minmax(0,1fr)_auto] gap-x-2.5 text-sm leading-snug"
          >
            <span
              className={cn("mt-1 size-3 rounded-full", getLeadStatusCellClass(item.status))}
              aria-hidden="true"
            />
            <span>
              {t(leadStatusLabelKey(item.status))}
              <span className="block text-xs text-muted-foreground">
                {item.baseline ? `${t("followUpTrackingStarted")} · ` : null}
                {dateFormat.format(new Date(item.at))}
              </span>
            </span>
            {item.durationMs === null ? null : (
              <span
                className={cn(
                  "font-semibold tabular-nums",
                  item.current && overdue && "text-[#8f1414]"
                )}
              >
                {item.current
                  ? t("followUpSoFar", { time: formatDuration(item.durationMs, locale) })
                  : formatDuration(item.durationMs, locale)}
              </span>
            )}
          </li>
        ))}
      </ol>
    </div>
  )
}

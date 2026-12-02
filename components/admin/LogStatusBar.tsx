"use client"

import type { SheetFilterChip } from "@/components/leads/LeadSheetActiveFilters"
import { useLanguage } from "@/components/i18n/LanguageProvider"
import { cn } from "cn"

export function AccessLogEventCount({
  count,
  isLoading,
}: {
  /** Null on the first load, before any real total exists. */
  count: number | null
  isLoading: boolean
}) {
  const { locale, t } = useLanguage()
  const label =
    count === null
      ? null
      : t("accessLogEventCount", { count: count.toLocaleString(locale === "da" ? "da-DK" : "en-GB") })

  return (
    <p
      className="ml-auto min-w-24 shrink-0 text-right text-sm whitespace-nowrap text-muted-foreground tabular-nums"
      aria-busy={isLoading || undefined}
    >
      {label === null ? (
        <span className="skeleton-shimmer inline-block h-4 w-16 rounded-md align-middle" />
      ) : (
        <span className={cn(isLoading && "opacity-50")}>{label}</span>
      )}
    </p>
  )
}

export function LogStatusBar({
  chips,
  showClear,
  onClear,
}: {
  chips: readonly SheetFilterChip[]
  showClear: boolean
  onClear: () => void
}) {
  const { t } = useLanguage()

  return (
    <div className="flex min-h-8 flex-wrap items-center gap-2">
      {chips.map((chip) => (
        <button
          key={chip.key}
          type="button"
          onClick={chip.onRemove}
          className="inline-flex h-7 max-w-full items-center gap-1 rounded-full border border-primary/25 bg-[#fff1e6] px-2 text-xs font-medium text-[#9a3412]"
        >
          <span className="truncate">{chip.label}</span>
          <span aria-hidden="true">×</span>
        </button>
      ))}
      <button
        type="button"
        className={cn("text-sm font-medium text-primary", !showClear && "invisible")}
        aria-hidden={!showClear || undefined}
        tabIndex={showClear ? 0 : -1}
        onClick={showClear ? onClear : undefined}
      >
        {t("accessLogClear")}
      </button>
    </div>
  )
}

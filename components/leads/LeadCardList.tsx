"use client"

import { useRef } from "react"
import { useVirtualizer } from "@tanstack/react-virtual"
import { PencilIcon } from "lucide-react"

import { LeadTimePill } from "@/components/follow-up/LeadTimePill"
import { useLanguage } from "@/components/i18n/LanguageProvider"
import { LeadStatusCellSelect } from "@/components/leads/LeadStatusCellSelect"
import { useLeadSelectOptions } from "@/components/leads/useLeadSelectOptions"
import { leadStatusLabelKey } from "@/lib/lead-sheet/lead-labels"
import { formatLeadDateTime } from "@/lib/leads/lead-datetime"
import { wonLeadMissingSalesPrice } from "@/lib/leads/won-sales-price"
import {
  getLeadStatusCellClass,
  getLeadStatusClass,
  type Lead,
  type LeadStatusId,
} from "@/lib/leads"
import { cn } from "cn"

/** Phone layout: one card per lead instead of the wide sheet. Only cards near the screen are drawn. */
export function LeadCardList({
  leads,
  emptyText,
  onEdit,
  onStatusChange,
}: {
  leads: readonly Lead[]
  emptyText: string
  onEdit: (id: string) => void
  /** With time in status on: the card shows the time and the lead date, and can change the status. */
  onStatusChange?: (id: string, status: LeadStatusId) => void
}) {
  const scrollRef = useRef<HTMLDivElement>(null)
  // eslint-disable-next-line react-hooks/incompatible-library -- rows are measured by the library
  const virtualizer = useVirtualizer({
    count: leads.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => (onStatusChange ? 176 : 100),
    getItemKey: (index) => leads[index]!.id,
    overscan: 6,
  })

  return (
    <div ref={scrollRef} className="min-h-0 flex-1 overflow-auto">
      {leads.length === 0 ? (
        <p className="px-4 py-10 text-center text-sm text-muted-foreground">{emptyText}</p>
      ) : (
        <ul className="relative my-2" style={{ height: virtualizer.getTotalSize() }}>
          {virtualizer.getVirtualItems().map((item) => (
            <li
              key={item.key}
              data-index={item.index}
              ref={virtualizer.measureElement}
              className="absolute inset-x-0 top-0 px-3 py-1"
              style={{ transform: `translateY(${item.start}px)` }}
            >
              <LeadCard
                lead={leads[item.index]!}
                onEdit={onEdit}
                onStatusChange={onStatusChange}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function LeadCard({
  lead,
  onEdit,
  onStatusChange,
}: {
  lead: Lead
  onEdit: (id: string) => void
  onStatusChange?: (id: string, status: LeadStatusId) => void
}) {
  const { t } = useLanguage()
  const { statuses } = useLeadSelectOptions()

  return (
    <div className="overflow-hidden rounded-xl border border-[#e8e0d8] bg-white">
      <div className="px-3.5 py-3">
        <div className="flex flex-col gap-1">
          <span className="flex items-start justify-between gap-3">
            <span className="min-w-0 truncate text-[15px] font-medium text-foreground">
              {lead.fullName || "–"}
            </span>
            <span className="flex shrink-0 items-center gap-2">
              {wonLeadMissingSalesPrice(lead) ? (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-950">
                  {t("leadSheetMissingSalesPrice")}
                </span>
              ) : null}
              {onStatusChange ? null : (
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 text-[11px] font-medium",
                    getLeadStatusClass(lead.status)
                  )}
                >
                  {t(leadStatusLabelKey(lead.status))}
                </span>
              )}
              <button
                type="button"
                onClick={() => onEdit(lead.id)}
                className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-primary/10 hover:text-primary"
                aria-label={t("leadSheetEditLead")}
                title={t("leadSheetEditLead")}
              >
                <PencilIcon className="size-4" aria-hidden="true" />
              </button>
            </span>
          </span>
          {lead.email ? (
            <span className="truncate text-sm text-muted-foreground">{lead.email}</span>
          ) : null}
        </div>
        {lead.phone ? (
          <a
            href={`tel:${lead.phone.replace(/\s/g, "")}`}
            className={cn(
              "text-sm text-primary",
              onStatusChange ? "inline-flex min-h-11 items-center font-medium" : "mt-1 inline-block"
            )}
          >
            {lead.phone}
          </a>
        ) : null}
      </div>
      {onStatusChange ? (
        <>
          <div className={cn("flex h-12 items-stretch", getLeadStatusCellClass(lead.status))}>
            <LeadStatusCellSelect
              status={lead.status}
              label={t("leadSheetColStatus")}
              options={statuses}
              onChange={(status) => onStatusChange(lead.id, status)}
            />
            <LeadTimePill lead={lead} className="mr-3 self-center" />
          </div>
          <p className="px-3.5 py-2 text-xs text-muted-foreground tabular-nums">
            {formatLeadDateTime(lead.date, lead.time)}
          </p>
        </>
      ) : null}
    </div>
  )
}

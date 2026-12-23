"use client"

import { XIcon } from "lucide-react"

import { LeadStatusHistory } from "@/components/follow-up/LeadStatusHistory"
import { timePillClass } from "@/components/follow-up/TimePill"
import { useLanguage } from "@/components/i18n/LanguageProvider"
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { useActiveOrganization } from "@/hooks/useActiveOrganization"
import { useNow } from "@/hooks/useNow"
import { formatDuration, isOverdue, timeInStatusMs, type TimedLead } from "@/lib/follow-up/rules"
import { cn } from "cn"

/**
 * Time in the current status; opens the lead's status history. Shows nothing for closed leads and
 * for clients without time in status. It updates itself, so the row around it does not re-render.
 */
export function LeadTimePill({
  lead,
  style = "short",
  className,
}: {
  lead: TimedLead & { id: string; fullName: string }
  style?: "short" | "long"
  className?: string
}) {
  const { locale, t } = useLanguage()
  const followUp = useActiveOrganization().organization?.followUp ?? null
  const now = useNow(followUp !== null)
  const time = followUp ? timeInStatusMs(lead, followUp, now) : null
  if (!followUp || time === null) return null

  const overdue = isOverdue(lead, followUp, now)
  return (
    <Popover>
      <PopoverTrigger
        data-lead-sheet-no-pan="true"
        aria-label={t(overdue ? "followUpPillLabelOverdue" : "followUpPillLabel", {
          time: formatDuration(time, locale),
        })}
        onClick={(event) => event.stopPropagation()}
        className={cn(
          timePillClass(overdue),
          // A larger area to tap than the pill itself.
          "relative cursor-pointer outline-none after:absolute after:-inset-x-1 after:-inset-y-2 focus-visible:ring-2 focus-visible:ring-[#1f5fd0]",
          className
        )}
      >
        {overdue ? "! " : null}
        {formatDuration(time, locale, style)}
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={6}
        className="z-[80] w-[min(21.5rem,calc(100vw-1.5rem))] gap-0 p-4 shadow-lg"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <p className="text-base font-semibold">{lead.fullName.trim() || t("followUpUnnamedLead")}</p>
          <PopoverClose
            aria-label={t("followUpClose")}
            className="-mt-1 -mr-1 inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-black/5 hover:text-foreground"
          >
            <XIcon className="size-4" aria-hidden="true" />
          </PopoverClose>
        </div>
        <div className="max-h-[min(24rem,60vh)] overflow-y-auto">
          <LeadStatusHistory leadId={lead.id} overdue={overdue} />
        </div>
      </PopoverContent>
    </Popover>
  )
}

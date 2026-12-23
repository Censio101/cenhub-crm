"use client"

import { LeadTimePill } from "@/components/follow-up/LeadTimePill"
import { LeadStatusCellSelect } from "@/components/leads/LeadStatusCellSelect"
import { TableCell } from "@/components/ui/table"
import { getLeadStatusCellClass, type Lead, type LeadStatusId } from "@/lib/leads"
import { cn } from "cn"

type StatusOption = { id: LeadStatusId; label: string }

export function LeadStatusTableCell({
  lead,
  options,
  label,
  onStatusChange,
  compact = false,
}: {
  lead: Lead
  options: ReadonlyArray<StatusOption>
  label: string
  onStatusChange: (status: LeadStatusId) => void
  /** Tight rows: the cell is as tall as the other controls. */
  compact?: boolean
}) {
  return (
    <TableCell
      data-lead-status-cell=""
      data-lead-sheet-no-pan="true"
      className={cn(
        "min-w-0 max-w-full p-0 transition-[background-color,color] duration-200 ease-out",
        getLeadStatusCellClass(lead.status)
      )}
    >
      <div className={cn("flex items-stretch", compact ? "h-9" : "h-12")}>
        <LeadStatusCellSelect
          status={lead.status}
          label={label}
          options={options}
          onChange={onStatusChange}
        />
        <LeadTimePill lead={lead} className="mr-2 self-center" />
      </div>
    </TableCell>
  )
}

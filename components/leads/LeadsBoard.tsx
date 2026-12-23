"use client"

import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react"
import { useSearchParams } from "next/navigation"
import { useVirtualizer } from "@tanstack/react-virtual"

import {
  CheckIcon,
  ChevronDownIcon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react"

import { useCompanyServices } from "@/hooks/useCompanyServices"
import { useFitToViewportHeight } from "@/hooks/useFitToViewportHeight"
import { AdminClientRouteGate } from "@/components/admin/AdminClientRouteGate"
import { ClientBoardEnter } from "@/components/client/ClientBoardEnter"
import { ClientCorePageShell } from "@/components/client/ClientCorePageShell"
import { useClientNavigation } from "@/components/client/ClientNavigationProvider"
import { LoadErrorNotice } from "@/components/client/LoadErrorNotice"
import { ClientBoardLoadingState } from "@/components/client/ClientBoardLoadingState"
import { AddLeadDialog, EditLeadDialog } from "@/components/leads/AddLeadDialog"
import { LeadSheetSortableHeader } from "@/components/leads/LeadSheetSortableHeader"
import { LeadSheetFilterBar } from "@/components/leads/LeadSheetFilterBar"
import { LeadSheetFocusShell } from "@/components/leads/LeadSheetFocusShell"
import {
  LeadSheetFormProgressCell,
  LeadSheetReadOnlyDateCell,
  LeadSheetReadOnlyWonDateCell,
  LeadSheetReadOnlyEmailCell,
  LeadSheetReadOnlyFullNameCell,
  LeadSheetReadOnlyPhoneCell,
  LeadSheetReadOnlyPlainCell,
  LeadSheetReadOnlySegmentCell,
  LeadSheetReadOnlyText,
} from "@/components/leads/LeadSheetReadOnlyCell"
import { LeadImageFieldCell } from "@/components/leads/LeadImageFieldCell"
import { LeadSheetEditableText } from "@/components/leads/LeadSheetEditableText"
import { LeadSheetNoteCell } from "@/components/leads/LeadSheetNoteCell"
import { LeadCardList } from "@/components/leads/LeadCardList"
import { UndoStatusToast, type StatusUndo } from "@/components/follow-up/UndoStatusToast"
import { useNow } from "@/hooks/useNow"
import { compareMostOverdueFirst, isOverdue } from "@/lib/follow-up/rules"
import { LeadSheetBulkSelectionBar } from "@/components/leads/LeadSheetBulkSelectionBar"
import { LeadSheetToolbarMenu } from "@/components/leads/LeadSheetToolbarMenu"
import { LeadSheetLeadQuickView } from "@/components/leads/LeadSheetLeadQuickView"
import { rowHeightEstimatePx, type SheetRowDensity } from "@/lib/leads/sheet-column-widths"
import { useLeadSheetScrollElement } from "@/components/leads/LeadSheetScrollContext"
import { LeadSheetScrollArea } from "@/components/leads/LeadSheetScrollArea"
import { LeadSheetViewControls } from "@/components/leads/LeadSheetViewControls"
import { LeadStatusTableCell } from "@/components/leads/LeadStatusTableCell"
import { SaveStatusBadge } from "@/components/leads/SaveStatusBadge"
import { useLeadSelectOptions } from "@/components/leads/useLeadSelectOptions"
import { useLanguage } from "@/components/i18n/LanguageProvider"
import { useSheetViewState } from "@/hooks/useSheetViewState"
import type { FunnelId } from "@/lib/performance/funnels"
import type { DateRange } from "@/lib/performance/types"
import { useActiveOrganization } from "@/hooks/useActiveOrganization"
import { canDeleteLeads } from "@/lib/auth/permissions"
import {
  useLeadSheetColumnLayout,
  type LeadSheetColumnLayout,
} from "@/hooks/useLeadSheetColumnLayout"
import { useLeads } from "@/hooks/useLeads"
import { LeadPipelineBar } from "@/components/leads/LeadPipelineBar"
import { Button } from "@/components/ui/button"
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  matchesStatusFilter,
  type StatusFilterValue,
} from "@/lib/leads/status-filter-groups"
import { formatCurrencyDKK, formatPercentage } from "@/lib/performance/format"
import { isServiceId, resolveServiceLabel } from "@/lib/performance/services"
import { columnDisplayLabel } from "@/lib/lead-sheet/column-display-label"
import { isCensioOnlyColumn } from "@/lib/lead-sheet/client-visibility"
import { leadFormProgressText, sheetHasPartialSteps } from "@/lib/lead-sheet/form-steps"
import { matchesFormFilter, type FormFilterValue } from "@/lib/leads/form-filter"
import { leadSegmentLabelKey, leadStatusLabelKey } from "@/lib/lead-sheet/lead-labels"
import {
  isQualityFieldKey,
  qualityTone,
  type QualityTone,
} from "@/lib/lead-sheet/quality"
import {
  formatServicesForDisplay,
  serviceIdsEditorFromSheet,
} from "@/lib/lead-sheet/service-ids-editor"
import type { LeadSheetTemplateColumn, ServiceIdsEditor } from "@/lib/lead-sheet/types"
import { ServiceTextCell } from "@/components/leads/ServiceTextCell"
import {
  computeLeadPipelineStats,
  filterDashboardLeads,
  formatLeadServices,
  getLeadServiceIds,
  getWonLeadCellClass,
  getWonLeadRowClass,
  type Lead,
  type LeadPipelineStats,
  type LeadStatusId,
} from "@/lib/leads"
import { downloadCsv, plainCustomFieldCell, toCsv } from "@/lib/leads/export-csv"
import {
  formatSessionStatusDisplay,
  isSessionStatusFieldKey,
  sessionStatusValuesEqual,
} from "@/lib/leads/session-status-display"
import { missingPriceCellClass } from "@/lib/leads/won-sales-price"
import { formatLeadDateTime } from "@/lib/leads/lead-datetime"
import {
  leadFormSourceFilterOptions,
  matchesLeadFormSourceFilter,
  shouldShowLeadFormSourceFilterForSheet,
} from "@/lib/leads/sheet-form-source-filter"
import {
  shouldShowLeadSourceFilter,
  shouldShowServiceFilter,
} from "@/lib/leads/sheet-filter-visibility"
import { leadMatchesServiceFilter } from "@/lib/leads/service-filter"
import { matchesSearch } from "@/lib/leads/search"
import {
  findDefaultDateColumnId,
  isColumnSortable,
  sortLeadsWithSheetState,
  type SheetSortDirection,
  type SheetSortState,
} from "@/lib/leads/sheet-sort"
import { cn } from "cn"

const cellInputClass =
  "h-8 w-full min-w-0 rounded-md border-0 bg-transparent px-1.5 text-sm outline-none placeholder:text-muted-foreground/60 focus:bg-white focus:ring-1 focus:ring-ring select-text"

/** Scrollable header cells (sticky top only) — below pinned date/name so they slide under on horizontal scroll. */
const leadHeaderCellClass =
  "sticky top-0 z-[25] h-11 border-b border-r border-white/15 bg-[#3f3a36] px-3 text-xs font-medium text-white"

/** Pinned sheet columns must stack above scrolling cells (open dropdown triggers use z-[6]). */
const SHEET_Z_PINNED_BODY = "z-[20]"
const SHEET_Z_PINNED_BODY_EDGE = "z-[21]"
const SHEET_Z_PINNED_HEADER = "z-[32]"
const SHEET_Z_PINNED_HEADER_EDGE = "z-[33]"

function parseMoney(value: string): number | null {
  const digits = value.replace(/[^\d]/g, "")
  if (!digits) return null
  const amount = Number(digits)
  return Number.isFinite(amount) ? amount : null
}

function CurrencyInput({
  value,
  label,
  emphasizePositive,
  disabled,
  onChange,
}: {
  value: number | null
  label: string
  emphasizePositive?: boolean
  disabled?: boolean
  onChange: (value: number | null) => void
}) {
  const [focused, setFocused] = useState(false)
  const [draft, setDraft] = useState("")

  return (
    <input
      inputMode="numeric"
      value={focused ? draft : value == null ? "" : formatCurrencyDKK(value)}
      placeholder="–"
      aria-label={label}
      disabled={disabled}
      className={cn(
        cellInputClass,
        "text-right tabular-nums",
        disabled && "cursor-not-allowed opacity-60",
        emphasizePositive && value != null && value > 0 ? "text-success-foreground" : ""
      )}
      onFocus={() => {
        setDraft(value == null ? "" : String(value))
        setFocused(true)
      }}
      onChange={(event) => {
        setDraft(event.target.value)
        onChange(parseMoney(event.target.value))
      }}
      onBlur={() => setFocused(false)}
    />
  )
}

function CellSelect<T extends string>({
  value,
  placeholder,
  options,
  onChange,
  className,
  disabled,
  label,
  optionClassName,
}: {
  value: T | ""
  placeholder: string
  options: ReadonlyArray<{ id: T; label: string }>
  onChange: (value: T | "") => void
  className?: string
  disabled?: boolean
  label: string
  optionClassName?: (id: T) => string
}) {
  return (
    <Select
      value={value || null}
      disabled={disabled}
      onValueChange={(next) => {
        if (typeof next !== "string") {
          onChange("")
          return
        }
        onChange(next as T)
      }}
    >
      <SelectTrigger
        size="sm"
        aria-label={label}
        className={cn(
          "h-8 min-w-[8.5rem] border-0 bg-transparent px-1.5 shadow-none hover:bg-transparent",
          className
        )}
      >
        <SelectValue placeholder={placeholder}>
          {options.find((option) => option.id === value)?.label}
        </SelectValue>
      </SelectTrigger>
      <SelectContent align="start" alignItemWithTrigger={false} className="z-[80]">
        {options.map((option) => (
          <SelectItem key={option.id} value={option.id} className={optionClassName?.(option.id)}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

const SHEET_DROPDOWN_TRIGGER_CLASS =
  "relative flex h-8 w-full min-w-0 max-w-full items-center justify-between gap-1.5 rounded-full border border-[#e4ddd4] bg-white px-2.5 text-left text-[13px] shadow-[0_1px_2px_rgba(26,18,8,0.06)] outline-none transition-[border-color,box-shadow] hover:border-[#d3c3b2] hover:bg-white hover:shadow-[0_1px_3px_rgba(26,18,8,0.08)] data-[popup-open]:border-primary/35 data-[popup-open]:bg-white data-[popup-open]:shadow-[0_2px_6px_rgba(26,18,8,0.1)] focus-visible:border-primary/40 focus-visible:ring-2 focus-visible:ring-primary/15"

const SHEET_DROPDOWN_PANEL_CLASS =
  "z-[80] w-52 rounded-xl border border-[#e4ddd4] bg-white p-1 shadow-[0_8px_22px_rgba(26,18,8,0.12)]"

const QUALITY_DOT_CLASS: Record<QualityTone, string> = {
  high: "bg-emerald-500",
  medium: "bg-amber-500",
  low: "bg-rose-400",
}

const QUALITY_TRIGGER_CLASS: Record<QualityTone, string> = {
  high: "border-emerald-200 bg-emerald-50 text-emerald-800 hover:border-emerald-300 hover:bg-emerald-50",
  medium: "border-amber-200 bg-amber-50 text-amber-800 hover:border-amber-300 hover:bg-amber-50",
  low: "border-rose-200 bg-rose-50 text-rose-800 hover:border-rose-300 hover:bg-rose-50",
}

/** Single-select custom column: popover picker (no inline text field). */
function LeadSheetSelectCell({
  value,
  options,
  label,
  placeholder,
  onChange,
  disabled,
  toneOf,
  clearLabel,
  getDisplayLabel,
  isOptionSelected,
}: {
  value: string
  options: ReadonlyArray<{ id: string; label: string }>
  label: string
  placeholder: string
  onChange: (value: string) => void
  disabled?: boolean
  /** Optional: colours the label (used for the quality column). */
  toneOf?: (value: string) => QualityTone | null
  /** Optional: adds an entry at the top that empties the cell (used for the quality column). */
  clearLabel?: string
  /** Optional: format stored value when it is not an exact option id. */
  getDisplayLabel?: (value: string) => string
  /** Optional: match option to value when ids differ (e.g. abandoned vs Ja). */
  isOptionSelected?: (optionId: string, value: string) => boolean
}) {
  const { t } = useLanguage()
  const [open, setOpen] = useState(false)
  const currentTone = toneOf && value ? toneOf(value) : null
  const optionMatches = (optionId: string) =>
    isOptionSelected ? isOptionSelected(optionId, value) : optionId === value
  const display =
    options.find((option) => optionMatches(option.id))?.label ??
    (value ? (getDisplayLabel?.(value) ?? value) : null)

  return (
    <div className="w-full min-w-0 max-w-full py-0.5" data-lead-sheet-no-pan="true">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          aria-label={label}
          disabled={disabled}
          data-lead-sheet-dropdown=""
          className={cn(
            SHEET_DROPDOWN_TRIGGER_CLASS,
            currentTone && QUALITY_TRIGGER_CLASS[currentTone],
            disabled && "cursor-not-allowed opacity-60"
          )}
        >
          {currentTone ? (
            <span
              className={cn("size-2 shrink-0 rounded-full", QUALITY_DOT_CLASS[currentTone])}
              aria-hidden="true"
            />
          ) : null}
          <span
            className={cn(
              "min-w-0 flex-1 truncate",
              !display && "text-muted-foreground",
              currentTone && "font-medium"
            )}
          >
            {display ?? placeholder}
          </span>
          <ChevronDownIcon className="size-4 shrink-0 opacity-50" />
        </PopoverTrigger>
        <PopoverContent align="start" alignOffset={4} className={SHEET_DROPDOWN_PANEL_CLASS}>
          <ul className="max-h-52 overflow-y-auto" role="listbox" aria-label={label}>
          {clearLabel ? (
            <li role="presentation">
              <button
                type="button"
                role="option"
                aria-selected={!value}
                className={cn(
                  "flex w-full items-center gap-2 rounded-full px-2.5 py-1.5 text-left text-sm text-muted-foreground hover:bg-[#f7f3ee]",
                  !value && "bg-primary/10 font-medium text-primary"
                )}
                onClick={() => {
                  onChange("")
                  setOpen(false)
                }}
              >
                <span
                  className={cn(
                    "flex size-4 shrink-0 items-center justify-center rounded-full border",
                    !value
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-input bg-background"
                  )}
                >
                  {!value ? <CheckIcon className="size-3" /> : null}
                </span>
                <span className="min-w-0 truncate">{clearLabel}</span>
              </button>
            </li>
          ) : null}
          {options.length === 0 ? (
            <li className="px-2 py-2 text-sm text-muted-foreground">{t("leadSheetSelectEmpty")}</li>
          ) : (
            options.map((option) => {
              const selected = optionMatches(option.id)
              return (
                <li key={option.id} role="presentation">
                  <button
                    type="button"
                    role="option"
                    aria-selected={selected}
                    className={cn(
                      "flex w-full items-center gap-2 rounded-full px-2.5 py-1.5 text-left text-sm hover:bg-[#f7f3ee]",
                      selected && "bg-primary/10 font-medium text-primary"
                    )}
                    onClick={() => {
                      onChange(option.id)
                      setOpen(false)
                    }}
                  >
                    <span
                      className={cn(
                        "flex size-4 shrink-0 items-center justify-center rounded-full border",
                        selected
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-input bg-background"
                      )}
                    >
                      {selected ? <CheckIcon className="size-3" /> : null}
                    </span>
                    {toneOf && toneOf(option.id) ? (
                      <span
                        className={cn(
                          "size-2 shrink-0 rounded-full",
                          QUALITY_DOT_CLASS[toneOf(option.id) as QualityTone]
                        )}
                        aria-hidden="true"
                      />
                    ) : null}
                    <span className="min-w-0 truncate">{option.label}</span>
                  </button>
                </li>
              )
            })
          )}
          </ul>
        </PopoverContent>
      </Popover>
    </div>
  )
}

function ServiceMultiSelect({
  value,
  onChange,
  label,
  disabled,
}: {
  value: string[]
  onChange: (value: string[]) => void
  label: string
  disabled?: boolean
}) {
  const { t } = useLanguage()
  const { enabledServices } = useCompanyServices()
  const options = useMemo(() => {
    const enabledIds = new Set(enabledServices.map((service) => service.id))
    const extras = value
      .filter((id) => !enabledIds.has(id))
      .map((id) => ({ id, label: resolveServiceLabel(id, enabledServices) }))
    return [...enabledServices, ...extras]
  }, [enabledServices, value])
  const summary = formatLeadServices({ serviceIds: value }, enabledServices)

  function toggle(id: string) {
    const next = value.includes(id) ? value.filter((item) => item !== id) : [...value, id]
    onChange(options.map((service) => service.id).filter((item) => next.includes(item)))
  }

  return (
    <div className="w-full min-w-0 max-w-full py-0.5" data-lead-sheet-no-pan="true">
      <Popover>
        <PopoverTrigger
          aria-label={label}
          disabled={disabled}
          data-lead-sheet-dropdown=""
          className={cn(SHEET_DROPDOWN_TRIGGER_CLASS, disabled && "cursor-not-allowed opacity-60")}
        >
          <span className={cn("min-w-0 flex-1 truncate", !summary && "text-muted-foreground")}>
            {summary || "Service"}
          </span>
          <ChevronDownIcon className="size-4 shrink-0 opacity-50" />
        </PopoverTrigger>
        <PopoverContent align="start" alignOffset={4} className={cn(SHEET_DROPDOWN_PANEL_CLASS, "gap-0.5")}>
        {options.length === 0 ? (
          <p className="px-2 py-1.5 text-sm text-muted-foreground">{t("leadSheetNoServices")}</p>
        ) : (
          options.map((service) => {
            const checked = value.includes(service.id)
            return (
              <button
                key={service.id}
                type="button"
                role="menuitemcheckbox"
                aria-checked={checked}
                className="flex w-full items-center gap-2 rounded-full px-2.5 py-1.5 text-left text-sm hover:bg-[#f7f3ee]"
                onClick={() => toggle(service.id)}
              >
                <span
                  className={cn(
                    "flex size-4 shrink-0 items-center justify-center rounded-[4px] border",
                    checked
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-input bg-background"
                  )}
                >
                  {checked ? <CheckIcon className="size-3" /> : null}
                </span>
                {service.label}
              </button>
            )
          })
        )}
        </PopoverContent>
      </Popover>
    </div>
  )
}

function SelectMultiCell({
  options,
  value,
  label,
  onChange,
}: {
  options: readonly string[]
  value: string[]
  label: string
  onChange: (value: string[]) => void
}) {
  const { t } = useLanguage()
  const summary = value.join(", ")

  function toggle(option: string) {
    onChange(value.includes(option) ? value.filter((item) => item !== option) : [...value, option])
  }

  return (
    <div className="w-full min-w-0 max-w-full py-0.5" data-lead-sheet-no-pan="true">
      <Popover>
        <PopoverTrigger
          aria-label={label}
          data-lead-sheet-dropdown=""
          className={SHEET_DROPDOWN_TRIGGER_CLASS}
        >
          <span className={cn("min-w-0 flex-1 truncate", !summary && "text-muted-foreground")}>
            {summary || t("leadSheetSelectPlaceholder")}
          </span>
          <ChevronDownIcon className="size-4 shrink-0 opacity-50" />
        </PopoverTrigger>
        <PopoverContent align="start" alignOffset={4} className={cn(SHEET_DROPDOWN_PANEL_CLASS, "gap-0.5")}>
          {options.length === 0 ? (
            <p className="px-2 py-1.5 text-sm text-muted-foreground">{t("leadSheetSelectEmpty")}</p>
          ) : (
            options.map((option) => {
              const checked = value.includes(option)
              return (
                <button
                  key={option}
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={checked}
                  className="flex w-full items-center gap-2 rounded-full px-2.5 py-1.5 text-left text-sm hover:bg-[#f7f3ee]"
                  onClick={() => toggle(option)}
                >
                  <span
                    className={cn(
                      "flex size-4 shrink-0 items-center justify-center rounded-[4px] border",
                      checked
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-input bg-background"
                    )}
                  >
                    {checked ? <CheckIcon className="size-3" /> : null}
                  </span>
                  {option}
                </button>
              )
            })
          )}
        </PopoverContent>
      </Popover>
    </div>
  )
}

function DeleteLeadButton({ leadName, onDelete }: { leadName: string; onDelete: () => void }) {
  const { t } = useLanguage()
  const [open, setOpen] = useState(false)

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t("leadSheetDeleteLeadConfirm")}
            className="text-muted-foreground hover:text-danger-foreground"
          />
        }
      >
        <Trash2Icon />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 gap-3 bg-[#f7f7f5] p-3">
        <PopoverHeader>
          <PopoverTitle>{t("leadSheetDeleteLead")}</PopoverTitle>
          <PopoverDescription>{leadName || t("leadSheetDeleteLead")}</PopoverDescription>
        </PopoverHeader>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
            {t("leadSheetCancel")}
          </Button>
          <Button
            variant="destructive"
            size="sm"
            onClick={() => {
              setOpen(false)
              onDelete()
            }}
          >
            {t("leadSheetDeleteLeadConfirm")}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}

function LeadPipelineFooter({ stats }: { stats: LeadPipelineStats }) {
  const { t } = useLanguage()
  return (
    <div
      aria-live="polite"
      className="sticky bottom-0 z-10 shrink-0 border-t border-border bg-[#f7f7f5] px-4 py-2.5 sm:px-6"
    >
      <dl className="flex flex-wrap items-baseline gap-x-5 gap-y-1 text-sm">
        <FooterStat
          label={t("leadSheetPipelineLost")}
          value={formatCurrencyDKK(stats.lostValue)}
          tone="danger"
        />
        <FooterStat
          label={t("leadSheetPipelineOpen")}
          value={formatCurrencyDKK(stats.pipelineValue)}
          tone="open"
        />
        <FooterStat
          label={t("leadSheetPipelineWon")}
          value={formatCurrencyDKK(stats.wonValue)}
          tone="success"
        />
        <FooterStat
          label={t("leadSheetPipelineCloseRate")}
          value={stats.closeRate == null ? "–" : formatPercentage(stats.closeRate)}
        />
        <FooterStat
          label={t("leadSheetPipelineAvgSale")}
          value={stats.averageWonSales == null ? "–" : formatCurrencyDKK(stats.averageWonSales)}
          tone="success"
        />
        <FooterStat
          label={t("leadSheetPipelineAvgProfit")}
          value={stats.averageWonProfit == null ? "–" : formatCurrencyDKK(stats.averageWonProfit)}
          tone="success"
        />
      </dl>
    </div>
  )
}

function FooterStat({
  label,
  value,
  tone,
}: {
  label: string
  value: string
  tone?: "success" | "danger" | "open"
}) {
  return (
    <div className="flex min-w-0 items-baseline gap-1.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd
        className={cn(
          "font-semibold tabular-nums",
          tone === "success" && "text-[#15803d]",
          tone === "open" && "text-[#1d4ed8]",
          tone === "danger" && "text-[#b91c1c]"
        )}
      >
        {value}
      </dd>
    </div>
  )
}

const ACTIONS_COL_PX = 108
const SELECT_COL_PX = 44

export type LeadSheetBulkSelection = {
  selectedIds: ReadonlySet<string>
  onToggle: (leadId: string) => void
  onToggleAllVisible: (select: boolean) => void
}

function columnBoxStyle(
  columnLayout: LeadSheetColumnLayout | undefined,
  col: LeadSheetTemplateColumn,
  colIndex: number,
  selectOffset: number
): { style?: CSSProperties } {
  if (!columnLayout) return {}
  const w = columnLayout.widthForColumn(col)
  const left = columnLayout.stickyLeftPx(colIndex)
  return {
    style: {
      width: w,
      minWidth: w,
      maxWidth: w,
      ...(left !== undefined ? { left: left + selectOffset } : {}),
    },
  }
}

function LeadSheetSelectAllCheckbox({
  leads,
  selectedIds,
  onToggleAllVisible,
}: {
  leads: readonly Lead[]
  selectedIds: ReadonlySet<string>
  onToggleAllVisible: (select: boolean) => void
}) {
  const { t } = useLanguage()
  const inputRef = useRef<HTMLInputElement>(null)
  const allSelected =
    leads.length > 0 && leads.every((lead) => selectedIds.has(lead.id))
  const someSelected = leads.some((lead) => selectedIds.has(lead.id))

  useEffect(() => {
    if (inputRef.current) {
      inputRef.current.indeterminate = someSelected && !allSelected
    }
  }, [allSelected, someSelected])

  return (
    <input
      ref={inputRef}
      type="checkbox"
      className="size-3.5 cursor-pointer accent-primary"
      aria-label={t("leadSheetSelectAll")}
      checked={allSelected}
      onChange={(e) => onToggleAllVisible(e.target.checked)}
    />
  )
}

const bulkSelectColumnAttrs = {
  "data-lead-sheet-no-pan": "true",
  "data-lead-sheet-bulk-select-cell": "true",
} as const

const bulkSelectHitTargetClass =
  "flex h-12 w-full cursor-pointer items-center px-2 select-none"

type LeadRowEnv = {
  t: ReturnType<typeof useLanguage>["t"]
  statuses: ReturnType<typeof useLeadSelectOptions>["statuses"]
  onUpdate: (id: string, patch: Partial<Lead>) => void
  columnLayout: LeadSheetColumnLayout | undefined
  selectOffset: number
  density: SheetRowDensity
  fullText: boolean
  serviceIdsEditor: ServiceIdsEditor
  enabledServices: ReturnType<typeof useCompanyServices>["enabledServices"]
}

function renderLeadColumnCell(
  env: LeadRowEnv,
  lead: Lead,
  col: LeadSheetTemplateColumn,
  colIndex: number
) {
  const { t, statuses, onUpdate, columnLayout, selectOffset, density, fullText } = env

  function stickyCellClass(colIndex: number) {
    if (columnLayout) {
      return cn(
        "px-2",
        colIndex <= 1 &&
          cn(
            "sticky bg-card",
            colIndex === 0 ? SHEET_Z_PINNED_BODY : SHEET_Z_PINNED_BODY_EDGE
          ),
        colIndex === 1 && "border-r border-border"
      )
    }
    return colIndex === 0
      ? cn("sticky left-0 w-36 min-w-36 px-2 bg-card", SHEET_Z_PINNED_BODY)
      : colIndex === 1
        ? cn("sticky left-36 min-w-44 border-r border-border px-2 bg-card", SHEET_Z_PINNED_BODY)
        : "px-2"
  }

  function cellBox(col: LeadSheetTemplateColumn, colIndex: number) {
    return columnBoxStyle(columnLayout, col, colIndex, selectOffset)
  }

  function renderColumnCell(lead: Lead, col: LeadSheetTemplateColumn, colIndex: number) {
    const priceCue = missingPriceCellClass(lead, col)
    const box = cellBox(col, colIndex)

    // Sticky first two columns follow template order (not always date + name).
    const stickyFirst = stickyCellClass(colIndex)

    const stickyBg = cn(
      stickyFirst,
      getWonLeadCellClass(lead.status) || (colIndex <= 1 && !columnLayout ? "bg-card" : ""),
      priceCue
    )
    const stickyLayout =
      columnLayout && colIndex <= 1 && box.style ? { style: box.style } : {}

    if (col.kind === "custom") {
      const key = col.customField.fieldKey
      const value = lead.customFields?.[key]
      const patchCustom = (next: unknown) =>
        onUpdate(lead.id, { customFields: { ...lead.customFields, [key]: next } })

      if (col.customField.fieldType === "image") {
        return (
          <TableCell key={col.id} className={cn("min-w-40 px-2", priceCue)}>
            <LeadImageFieldCell
              leadId={lead.id}
              fieldKey={key}
              value={value}
              onChange={(next) => patchCustom(next)}
            />
          </TableCell>
        )
      }

      if (col.customField.fieldType === "textarea") {
        return (
          <TableCell key={col.id} className={cn("min-w-44 max-w-[15rem] px-2 py-1.5", priceCue)}>
            <LeadSheetNoteCell
              value={typeof value === "string" ? value : ""}
              fieldLabel={col.customField.label}
              leadName={lead.fullName}
              formattedView={col.formattedView === true}
              onChange={(next) => patchCustom(next)}
            />
          </TableCell>
        )
      }

      if (isSessionStatusFieldKey(key)) {
        const label =
          value == null || value === ""
            ? ""
            : formatSessionStatusDisplay(value)
        return (
          <TableCell key={col.id} className={cn("min-w-28 px-2", priceCue)}>
            <LeadSheetReadOnlyText fullText={fullText} title={label || undefined}>
              {label}
            </LeadSheetReadOnlyText>
          </TableCell>
        )
      }

      const plainKind =
        col.customField.fieldType === "number"
          ? "number"
          : col.customField.fieldType === "date"
            ? "date"
            : col.customField.fieldType === "time"
              ? "time"
              : col.customField.fieldType === "text"
                ? "text"
                : null
      if (density === "compact" && plainKind) {
        return (
          <TableCell
            key={col.id}
            className={cn(plainKind === "number" ? "min-w-28 px-2" : "min-w-36 px-2", priceCue)}
          >
            <LeadSheetEditableText
              value={value}
              kind={plainKind}
              label={col.customField.label}
              onCommit={(next) => patchCustom(next)}
              fullText={fullText}
            />
          </TableCell>
        )
      }

      if (col.customField.fieldType === "number") {
        return (
          <TableCell key={col.id} className={cn("min-w-28 px-2", priceCue)}>
            <input
              type="number"
              value={typeof value === "number" ? value : ""}
              className={cellInputClass}
              onChange={(e) => patchCustom(e.target.value === "" ? null : Number(e.target.value))}
            />
          </TableCell>
        )
      }

      if (col.customField.fieldType === "select" && col.customField.config.multiple) {
        const options = col.customField.config.options ?? []
        const selected = Array.isArray(value)
          ? value.filter((item): item is string => typeof item === "string")
          : typeof value === "string" && value
            ? [value]
            : []
        return (
          <TableCell key={col.id} className={cn("min-w-0 max-w-full px-1", priceCue)}>
            <SelectMultiCell
              options={options}
              value={selected}
              label={col.customField.label}
              onChange={(next) => patchCustom(next)}
            />
          </TableCell>
        )
      }

      if (col.customField.fieldType === "select") {
        const options = col.customField.config.options ?? []
        const current = typeof value === "string" ? value : ""
        const sessionStatus = isSessionStatusFieldKey(key)
        // A value whose option was removed from the column stays visible, marked "removed".
        const cellOptions = options.map((o) => ({
          id: o,
          label: sessionStatus ? formatSessionStatusDisplay(o) : o,
        }))
        const currentMatchesOption =
          sessionStatus && current
            ? options.some((o) => sessionStatusValuesEqual(o, current))
            : options.includes(current)
        if (current && !currentMatchesOption) {
          const removedLabel = sessionStatus
            ? formatSessionStatusDisplay(current)
            : current
          cellOptions.push({
            id: current,
            label: `${removedLabel} (${t("leadSheetSelectRemoved")})`,
          })
        }
        return (
          <TableCell key={col.id} className={cn("min-w-0 max-w-full px-1", priceCue)}>
            <LeadSheetSelectCell
              value={current}
              label={col.customField.label}
              placeholder={
                isQualityFieldKey(col.customField.fieldKey)
                  ? t("leadSheetQualityNotRated")
                  : t("leadSheetSelectPlaceholder")
              }
              options={cellOptions}
              onChange={(v) => patchCustom(v)}
              toneOf={
                isQualityFieldKey(col.customField.fieldKey) ? qualityTone : undefined
              }
              clearLabel={
                isQualityFieldKey(col.customField.fieldKey)
                  ? t("leadSheetQualityNotRated")
                  : undefined
              }
              getDisplayLabel={
                sessionStatus ? (v) => formatSessionStatusDisplay(v) : undefined
              }
              isOptionSelected={
                sessionStatus
                  ? (optionId, v) => sessionStatusValuesEqual(optionId, v)
                  : undefined
              }
            />
          </TableCell>
        )
      }

      const inputType =
        col.customField.fieldType === "date"
          ? "date"
          : col.customField.fieldType === "time"
            ? "time"
            : "text"

      return (
        <TableCell key={col.id} className={cn("min-w-36 px-2", priceCue)}>
          <input
            type={inputType}
            value={typeof value === "string" ? value : ""}
            className={cellInputClass}
            onChange={(e) => patchCustom(e.target.value)}
          />
        </TableCell>
      )
    }

    switch (col.builtinKey) {
      case "date":
        return (
          <LeadSheetReadOnlyDateCell
            key={col.id}
            lead={lead}
            className={stickyBg}
            style={stickyLayout.style}
            fullText={fullText}
          />
        )
      case "fullName":
        return (
          <LeadSheetReadOnlyFullNameCell
            key={col.id}
            lead={lead}
            className={stickyBg}
            style={stickyLayout.style}
            fullText={fullText}
          />
        )
      case "email":
        return <LeadSheetReadOnlyEmailCell key={col.id} lead={lead} className={priceCue} />
      case "phone":
        return <LeadSheetReadOnlyPhoneCell key={col.id} lead={lead} className={priceCue} />
      case "segment":
        return (
          <LeadSheetReadOnlySegmentCell key={col.id} lead={lead} className={cn("px-1", priceCue)} />
        )
      case "companyName":
        return (
          <LeadSheetReadOnlyPlainCell
            key={col.id}
            value={lead.companyName}
            className={cn("min-w-44 px-2", priceCue)}
            fullText={fullText}
          />
        )
      case "address":
        return (
          <LeadSheetReadOnlyPlainCell
            key={col.id}
            value={lead.address}
            className={cn("min-w-44 px-2", priceCue)}
            fullText={fullText}
          />
        )
      case "zipCode":
        return (
          <LeadSheetReadOnlyPlainCell
            key={col.id}
            value={lead.zipCode}
            className={cn("min-w-24 px-2", priceCue)}
            fullText={fullText}
          />
        )
      case "city":
        return (
          <LeadSheetReadOnlyPlainCell
            key={col.id}
            value={lead.city}
            className={cn("min-w-32 px-2", priceCue)}
            fullText={fullText}
          />
        )
      case "serviceIds":
        return (
          <TableCell key={col.id} className={cn("min-w-0 max-w-full px-1", priceCue)}>
            {env.serviceIdsEditor === "text" ? (
              <ServiceTextCell
                lead={lead}
                enabledServices={env.enabledServices}
                label={t("leadSheetColServiceIds")}
                onChange={(serviceLabels) => {
                  onUpdate(lead.id, { serviceLabels, serviceIds: [], service: "" })
                }}
              />
            ) : (
              <ServiceMultiSelect
                value={getLeadServiceIds(lead)}
                label={t("leadSheetColServiceIds")}
                onChange={(serviceIds) => {
                  const first = serviceIds[0] ?? ""
                  onUpdate(lead.id, {
                    serviceIds,
                    serviceLabels: [],
                    service: isServiceId(first) ? first : "",
                  })
                }}
              />
            )}
          </TableCell>
        )
      case "metaAdId":
        return (
          <LeadSheetReadOnlyPlainCell
            key={col.id}
            value={lead.metaAdId}
            className={cn("min-w-48 px-2", priceCue)}
            mono
            fullText={fullText}
          />
        )
      case "formProgress":
        return (
          <LeadSheetFormProgressCell
            key={col.id}
            lead={lead}
            total={col.formStepsTotal}
            className={cn("min-w-32 px-2", priceCue)}
          />
        )
      case "wonDate":
        return (
          <LeadSheetReadOnlyWonDateCell
            key={col.id}
            lead={lead}
            className={cn("min-w-28 px-2", priceCue)}
            fullText={fullText}
          />
        )
      case "status":
        return (
          <LeadStatusTableCell
            key={`${lead.id}-${col.id}`}
            lead={lead}
            label={t("leadSheetColStatus")}
            options={statuses}
            compact={density === "compact"}
            onStatusChange={(status) => onUpdate(lead.id, { status })}
          />
        )
      case "salesPrice":
        return (
          <TableCell key={col.id} className={cn("min-w-32 px-2", priceCue)}>
            <CurrencyInput
              value={lead.salesPrice}
              label={t("leadSheetColSalesPrice")}
              onChange={(salesPrice) => onUpdate(lead.id, { salesPrice })}
            />
          </TableCell>
        )
      case "profit":
        return (
          <TableCell key={col.id} className={cn("min-w-32 px-2", priceCue)}>
            <CurrencyInput
              value={lead.profit}
              label={t("leadSheetColProfit")}
              emphasizePositive
              onChange={(profit) => onUpdate(lead.id, { profit })}
            />
          </TableCell>
        )
      case "ltv":
        return (
          <TableCell key={col.id} className={cn("min-w-32 px-2", priceCue)}>
            <CurrencyInput
              value={lead.ltv}
              label={t("leadSheetColLtv")}
              onChange={(ltv) => onUpdate(lead.id, { ltv })}
            />
          </TableCell>
        )
      default:
        return null
    }
  }

  return renderColumnCell(lead, col, colIndex)
}

type LeadTableRowProps = {
  lead: Lead
  env: LeadRowEnv
  columns: LeadSheetTemplateColumn[]
  quickViewColumns: readonly LeadSheetTemplateColumn[]
  separatePinnedColumns: boolean
  canDelete: boolean
  /** undefined: bulk select is off. */
  bulkSelected: boolean | undefined
  onToggle: (id: string) => void
  onEdit: (id: string) => void
  onDelete: (id: string) => void
  measureRef: (node: Element | null) => void
  index: number
}

/**
 * One sheet row. It re-draws only when its own lead (or the sheet setup) changes, so scrolling,
 * which swaps a few rows in and out, never re-draws the rows that stay on screen.
 */
const LeadTableRow = memo(function LeadTableRow({
  lead,
  env,
  columns,
  quickViewColumns,
  separatePinnedColumns,
  canDelete,
  bulkSelected,
  onToggle,
  onEdit,
  onDelete,
  measureRef,
  index,
}: LeadTableRowProps) {
  const { t } = env
  return (
    <TableRow
      data-index={index}
      ref={measureRef}
      className={
        separatePinnedColumns
          ? bulkSelected !== undefined
            ? "text-[#1f4d30] hover:bg-transparent [&>td:nth-child(2)]:bg-[#e8f3eb] [&>td:nth-child(3)]:bg-[#e8f3eb] [&>td:nth-child(n+4):not(:last-child):not([data-lead-status-cell])]:bg-white [&>td:nth-child(n+4):not(:last-child):not([data-lead-status-cell])]:text-foreground [&:hover>td:nth-child(2)]:bg-[#dceee1] [&:hover>td:nth-child(3)]:bg-[#dceee1] [&:hover>td:nth-child(n+4):not(:last-child):not([data-lead-status-cell])]:bg-[#f7f4ef]"
            : "text-[#1f4d30] hover:bg-transparent [&>td:nth-child(-n+2)]:bg-[#e8f3eb] [&>td:nth-child(n+3):not(:last-child):not([data-lead-status-cell])]:bg-white [&>td:nth-child(n+3):not(:last-child):not([data-lead-status-cell])]:text-foreground [&:hover>td:nth-child(-n+2)]:bg-[#dceee1] [&:hover>td:nth-child(n+3):not(:last-child):not([data-lead-status-cell])]:bg-[#f7f4ef]"
          : getWonLeadRowClass(lead.status)
      }
    >
      {bulkSelected !== undefined ? (
        <TableCell
          {...bulkSelectColumnAttrs}
          className={cn(
            cn(
              "sticky left-0 w-11 min-w-11 cursor-pointer border-r border-[#eee7de] bg-card p-0",
              SHEET_Z_PINNED_BODY_EDGE
            ),
            getWonLeadCellClass(lead.status)
          )}
        >
          <label className={bulkSelectHitTargetClass}>
            <input
              type="checkbox"
              className="size-3.5 cursor-pointer accent-primary"
              aria-label={t("leadSheetSelectRow")}
              checked={bulkSelected}
              onChange={() => onToggle(lead.id)}
            />
          </label>
        </TableCell>
      ) : null}
      {columns.map((col, colIndex) => renderLeadColumnCell(env, lead, col, colIndex))}
      <TableCell
        className={cn(
          cn(
            "sticky right-0 w-[6.75rem] min-w-[6.75rem] border-l border-border bg-card px-0.5",
            SHEET_Z_PINNED_BODY
          ),
          getWonLeadCellClass(lead.status)
        )}
      >
        <div className="flex items-center justify-center gap-0">
          <LeadSheetLeadQuickView lead={lead} columns={quickViewColumns} />
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={t("leadSheetEditLead")}
            title={t("leadSheetEditLead")}
            className="text-muted-foreground hover:bg-primary/10 hover:text-primary"
            onClick={() => onEdit(lead.id)}
          >
            <PencilIcon />
          </Button>
          {canDelete ? (
            <DeleteLeadButton leadName={lead.fullName.trim()} onDelete={() => onDelete(lead.id)} />
          ) : null}
        </div>
      </TableCell>
    </TableRow>
  )
})

export function LeadsTable({
  columns,
  leads,
  emptyText,
  sheetSort,
  onSheetSort,
  onUpdate,
  onEdit,
  onDelete,
  separatePinnedColumns = false,
  columnLayout,
  detailColumns,
  bulkSelection,
  canDelete = false,
  serviceIdsEditor,
  enabledServices,
}: {
  /** Only client admins (and Censio admins) see the delete button. */
  canDelete?: boolean
  columns: LeadSheetTemplateColumn[]
  /** Full template columns for the read-only quick-view popup (defaults to visible columns). */
  detailColumns?: readonly LeadSheetTemplateColumn[]
  bulkSelection?: LeadSheetBulkSelection
  leads: Lead[]
  emptyText: string
  sheetSort: SheetSortState
  onSheetSort: (columnId: string, direction: SheetSortDirection | null) => void
  onUpdate: (id: string, patch: Partial<Lead>) => void
  onEdit: (id: string) => void
  onDelete: (id: string) => void
  /** Customer sheet: the two frozen columns read as fixed, and the rest as the scrolling area. */
  separatePinnedColumns?: boolean
  columnLayout?: LeadSheetColumnLayout
  serviceIdsEditor: ServiceIdsEditor
  enabledServices: ReturnType<typeof useCompanyServices>["enabledServices"]
}) {
  const { t } = useLanguage()
  const { statuses } = useLeadSelectOptions()
  const scrollElement = useLeadSheetScrollElement()
  const selectOffset = bulkSelection ? SELECT_COL_PX : 0
  const colSpan = columns.length + 1 + (bulkSelection ? 1 : 0)
  const quickViewColumns = detailColumns ?? columns

  // Handlers keep one identity for the table's life (they call the newest props), so rows that
  // stay on screen are not re-drawn when the parent re-renders.
  const latest = useRef({ onUpdate, onEdit, onDelete, onToggle: bulkSelection?.onToggle })
  useEffect(() => {
    latest.current = { onUpdate, onEdit, onDelete, onToggle: bulkSelection?.onToggle }
  })
  const stable = useMemo(
    () => ({
      onUpdate: (id: string, patch: Partial<Lead>) => latest.current.onUpdate(id, patch),
      onEdit: (id: string) => latest.current.onEdit(id),
      onDelete: (id: string) => latest.current.onDelete(id),
      onToggle: (id: string) => latest.current.onToggle?.(id),
    }),
    []
  )
  const density = "compact" as const satisfies SheetRowDensity
  const fullText = columnLayout?.displayMode === "full"
  const rowEnv = useMemo<LeadRowEnv>(
    () => ({
      t,
      statuses,
      onUpdate: stable.onUpdate,
      columnLayout,
      selectOffset,
      density,
      fullText,
      serviceIdsEditor,
      enabledServices,
    }),
    [t, statuses, stable, columnLayout, selectOffset, density, fullText, serviceIdsEditor, enabledServices]
  )

  const rowVirtualizer = useVirtualizer({
    count: leads.length,
    getScrollElement: () => scrollElement,
    estimateSize: () => rowHeightEstimatePx(density),
    overscan: 14,
    // Rows are measured, so a row that is taller than the estimate never shifts the list.
    measureElement: (el) => el.getBoundingClientRect().height,
  })
  const virtualRows = rowVirtualizer.getVirtualItems()
  const virtualPaddingTop = virtualRows.length > 0 ? virtualRows[0]!.start : 0
  const virtualPaddingBottom =
    virtualRows.length > 0
      ? rowVirtualizer.getTotalSize() - virtualRows[virtualRows.length - 1]!.end
      : 0

  function headerLabel(col: LeadSheetTemplateColumn) {
    return columnDisplayLabel(col, t)
  }

  function cellBox(col: LeadSheetTemplateColumn, colIndex: number) {
    return columnBoxStyle(columnLayout, col, colIndex, selectOffset)
  }

  const tableMinWidth = columnLayout
    ? columns.reduce((sum, col) => sum + columnLayout.widthForColumn(col), 0) +
        ACTIONS_COL_PX +
        selectOffset
    : undefined

  return (
    <Table
      containerClassName="overflow-visible"
      className={cn(
        "border-separate border-spacing-0",
        columnLayout &&
          "table-fixed [&_td]:!min-w-0 [&_th]:!min-w-0 [&_td]:overflow-visible [&_th]:overflow-visible [&_[data-popup-open]]:relative [&_[data-popup-open]]:z-[6]",
        !columnLayout && "min-w-[96rem]"
      )}
      style={tableMinWidth ? { minWidth: tableMinWidth } : undefined}
    >
      {columnLayout ? (
        <colgroup>
          {bulkSelection ? (
            <col style={{ width: SELECT_COL_PX, minWidth: SELECT_COL_PX }} />
          ) : null}
          {columns.map((col) => {
            const w = columnLayout.widthForColumn(col)
            return <col key={col.id} style={{ width: w, minWidth: w }} />
          })}
          <col style={{ width: ACTIONS_COL_PX, minWidth: ACTIONS_COL_PX }} />
        </colgroup>
      ) : null}
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          {bulkSelection ? (
            <TableHead
              {...bulkSelectColumnAttrs}
              className={cn(
                leadHeaderCellClass,
                cn(
                  "sticky top-0 left-0 w-11 min-w-11 cursor-pointer p-0",
                  SHEET_Z_PINNED_HEADER_EDGE
                ),
                columnLayout && "border-r border-white/15"
              )}
            >
              <label className="flex h-11 w-full cursor-pointer items-center px-2 select-none">
                <LeadSheetSelectAllCheckbox
                  leads={leads}
                  selectedIds={bulkSelection.selectedIds}
                  onToggleAllVisible={bulkSelection.onToggleAllVisible}
                />
              </label>
            </TableHead>
          ) : null}
          {columns.map((col, index) => {
            const label = headerLabel(col)
            const adminOnly = isCensioOnlyColumn(col)
            const sortable = isColumnSortable(col)
            const box = cellBox(col, index)
            const headInner = sortable ? (
              <LeadSheetSortableHeader
                columnId={col.id}
                label={label}
                sort={sheetSort}
                onSort={onSheetSort}
              />
            ) : (
              <span className="block truncate">{label}</span>
            )
            return (
              <TableHead
                key={col.id}
                className={cn(
                  leadHeaderCellClass,
                  columnLayout
                    ? cn(
                        "px-2",
                        index <= 1 &&
                          cn(
                            "sticky top-0",
                            index === 0 ? SHEET_Z_PINNED_HEADER : SHEET_Z_PINNED_HEADER_EDGE
                          ),
                        index === 1 && "border-r border-white/15"
                      )
                    : cn(
                        bulkSelection &&
                          index === 0 &&
                          cn("sticky top-0 left-11 w-36 min-w-36", SHEET_Z_PINNED_HEADER),
                        bulkSelection &&
                          index === 1 &&
                          cn(
                            "sticky top-0 left-[calc(2.75rem+9rem)] min-w-44",
                            SHEET_Z_PINNED_HEADER
                          ),
                        !bulkSelection &&
                          index === 0 &&
                          cn("sticky top-0 left-0 w-36 min-w-36", SHEET_Z_PINNED_HEADER),
                        !bulkSelection &&
                          index === 1 &&
                          cn("sticky top-0 left-36 min-w-44", SHEET_Z_PINNED_HEADER)
                      )
                )}
                style={columnLayout ? box.style : undefined}
                title={adminOnly ? `${label} — ${t("leadSheetsAdminOnlyChip")}` : label}
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  <span className="min-w-0 flex-1">{headInner}</span>
                  {adminOnly ? (
                    <span className="shrink-0 rounded bg-amber-200 px-1 py-px text-[9px] font-bold uppercase tracking-wide text-amber-950">
                      {t("leadSheetsAdminOnlyMark")}
                    </span>
                  ) : null}
                </span>
              </TableHead>
            )
          })}
          <TableHead
            className={cn(
              leadHeaderCellClass,
              cn(
                "sticky top-0 right-0 w-[6.75rem] min-w-[6.75rem] border-r-0 border-l px-1 text-center",
                SHEET_Z_PINNED_HEADER
              )
            )}
          >
            <span className="sr-only">{t("leadSheetRowActions")}</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody
        className={cn(
          "[&_td]:border-b [&_td]:border-b-[#eee7de]",
          // Tight rows: less padding around the controls (dropdown wrappers drop their own too).
          density === "compact" &&
            "[&_td:not([data-lead-status-cell])]:!py-0.5 [&_td:not([data-lead-status-cell])_[data-lead-sheet-no-pan]]:!py-0"
        )}
      >
        {leads.length === 0 ? (
          <TableRow className="hover:bg-transparent">
            <TableCell
              colSpan={colSpan}
              className="px-4 py-10 text-center text-sm text-muted-foreground"
            >
              {emptyText}
            </TableCell>
          </TableRow>
        ) : (
          <>
            {virtualPaddingTop > 0 ? (
              <TableRow aria-hidden className="pointer-events-none hover:bg-transparent">
                <TableCell colSpan={colSpan} className="border-0 p-0" style={{ height: virtualPaddingTop }} />
              </TableRow>
            ) : null}
            {virtualRows.map((virtualRow) => {
              const lead = leads[virtualRow.index]!
              return (
                <LeadTableRow
                  key={lead.id}
                  lead={lead}
                  index={virtualRow.index}
                  measureRef={rowVirtualizer.measureElement}
                  env={rowEnv}
                  columns={columns}
                  quickViewColumns={quickViewColumns}
                  separatePinnedColumns={separatePinnedColumns}
                  canDelete={canDelete}
                  bulkSelected={bulkSelection ? bulkSelection.selectedIds.has(lead.id) : undefined}
                  onToggle={stable.onToggle}
                  onEdit={stable.onEdit}
                  onDelete={stable.onDelete}
                />
              )
            })}
            {virtualPaddingBottom > 0 ? (
              <TableRow aria-hidden className="pointer-events-none hover:bg-transparent">
                <TableCell
                  colSpan={colSpan}
                  className="border-0 p-0"
                  style={{ height: virtualPaddingBottom }}
                />
              </TableRow>
            ) : null}
          </>
        )}
      </TableBody>
    </Table>
  )
}

export function LeadsBoard() {
  const { enabledServices, loaded: servicesLoaded } = useCompanyServices()
  const { t } = useLanguage()
  const { animateBoardEnter, markWorkspaceWarm } = useClientNavigation()
  const { view, pending, onPresetChange, onCustomRange: onSheetCustomRange } =
    useSheetViewState("/leads")
  const dateIsAllTime = view.preset === "all_time"
  const resetDate = useCallback(() => onPresetChange("all_time"), [onPresetChange])
  const {
    leads,
    leadSheet,
    funnelFormViews,
    loading,
    error,
    dataSource,
    saveStatus,
    updateLead,
    saveLead,
    createLead,
    deleteLead,
    deleteLeadsBulk,
    reload,
  } = useLeads({ liveSync: true })

  const { organization, role } = useActiveOrganization()
  const canBulkDeleteLeads = role === "censio_admin"
  const mayDeleteLeads = canDeleteLeads(role)

  // Time in status. Null when it is switched off for this client; the page is then unchanged.
  const followUp = organization?.followUp ?? null
  const now = useNow(followUp !== null)
  // The Follow-up page and the reminder email link here with only the overdue leads shown.
  const linkedToOverdue = useSearchParams().get("overdue") === "1"
  const [overdueOnly, setOverdueOnly] = useState(linkedToOverdue)
  const [overdueFirst, setOverdueFirst] = useState(linkedToOverdue)
  const [statusUndo, setStatusUndo] = useState<StatusUndo | null>(null)
  const clearStatusUndo = useCallback(() => setStatusUndo(null), [])

  const [selectedLeadIds, setSelectedLeadIds] = useState(() => new Set<string>())
  const [bulkSelectMode, setBulkSelectMode] = useState(false)
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false)

  const toggleLeadSelected = useCallback((leadId: string) => {
    setSelectedLeadIds((prev) => {
      const next = new Set(prev)
      if (next.has(leadId)) next.delete(leadId)
      else next.add(leadId)
      return next
    })
  }, [])

  const clearLeadSelection = useCallback(() => {
    setSelectedLeadIds(new Set())
  }, [])

  const exitBulkSelectMode = useCallback(() => {
    setBulkSelectMode(false)
    clearLeadSelection()
    setBulkDeleteOpen(false)
  }, [clearLeadSelection])

  useEffect(() => {
    if (!loading) markWorkspaceWarm()
  }, [loading, markWorkspaceWarm])

  const leadDateSpan = useMemo(() => {
    let earliest: string | null = null
    let latest: string | null = null
    for (const lead of leads) {
      if (!lead.date) continue
      if (!earliest || lead.date < earliest) earliest = lead.date
      if (!latest || lead.date > latest) latest = lead.date
    }
    return { earliest, latest }
  }, [leads])
  const [statusFilter, setStatusFilter] = useState<StatusFilterValue>("all")
  const [sheetService, setSheetService] = useState<string | null>(null)
  const [sheetFunnel, setSheetFunnel] = useState<FunnelId | "all">("all")
  const [sheetFormSource, setSheetFormSource] = useState<string | "all">("all")
  const [formFilter, setFormFilter] = useState<FormFilterValue>("all")
  const formStepsTotal = leadSheet.template.formStepsTotal ?? null
  // The Complete / Partial filter is offered whenever partial steps is on, with or without a total.
  const hasPartialSteps = sheetHasPartialSteps(leadSheet)
  const showServiceFilter = shouldShowServiceFilter(servicesLoaded, enabledServices)
  const showSourceFilter = useMemo(() => shouldShowLeadSourceFilter(leads), [leads])
  const formSourceOptions = useMemo(
    () => leadFormSourceFilterOptions(funnelFormViews, leads),
    [funnelFormViews, leads]
  )
  const showFormSourceFilter = useMemo(
    () => shouldShowLeadFormSourceFilterForSheet(funnelFormViews, leads),
    [funnelFormViews, leads]
  )
  useEffect(() => {
    if (!showServiceFilter && sheetService) setSheetService(null)
  }, [showServiceFilter, sheetService])
  useEffect(() => {
    if (!showSourceFilter && sheetFunnel !== "all") setSheetFunnel("all")
  }, [showSourceFilter, sheetFunnel])
  useEffect(() => {
    if (!showFormSourceFilter && sheetFormSource !== "all") setSheetFormSource("all")
  }, [showFormSourceFilter, sheetFormSource])
  useEffect(() => {
    if (sheetFormSource !== "all" && !formSourceOptions.includes(sheetFormSource)) {
      setSheetFormSource("all")
    }
  }, [formSourceOptions, sheetFormSource])
  const [sheetSort, setSheetSort] = useState<SheetSortState>(null)
  const [search, setSearch] = useState("")
  const [sheetFocusOpen, setSheetFocusOpen] = useState(false)
  const { ref: sheetFitRef, style: sheetFitStyle } = useFitToViewportHeight()
  const [editingId, setEditingId] = useState<string | null>(null)
  const editingLead = editingId ? (leads.find((lead) => lead.id === editingId) ?? null) : null

  const scoped = useMemo(
    () => filterDashboardLeads(leads, { range: view.range, ignoreDate: dateIsAllTime }),
    [dateIsAllTime, leads, view.range]
  )

  const sheetScoped = useMemo(
    () =>
      scoped.filter((lead) => {
        if (!leadMatchesServiceFilter(lead, sheetService, enabledServices)) return false
        if (sheetFunnel !== "all" && lead.platform !== sheetFunnel) return false
        if (!matchesLeadFormSourceFilter(lead, sheetFormSource)) return false
        if (!matchesFormFilter(lead, formStepsTotal, formFilter)) return false
        return true
      }),
    [
      enabledServices,
      formFilter,
      formStepsTotal,
      scoped,
      sheetFormSource,
      sheetFunnel,
      sheetService,
    ]
  )

  const statusCounts = useMemo(() => {
    const counts: Partial<Record<LeadStatusId, number>> = {}
    for (const lead of sheetScoped) {
      counts[lead.status] = (counts[lead.status] ?? 0) + 1
    }
    return counts
  }, [sheetScoped])

  const inFilters = useMemo(
    () => sheetScoped.filter((lead) => matchesStatusFilter(lead.status, statusFilter)),
    [sheetScoped, statusFilter]
  )

  const searched = useMemo(
    () =>
      search.trim()
        ? inFilters.filter((lead) =>
            matchesSearch(
              [lead.fullName, lead.email, lead.phone, lead.companyName, lead.city, lead.address],
              search
            )
          )
        : inFilters,
    [inFilters, search]
  )

  const overdueLeads = useMemo(
    () => (followUp ? searched.filter((lead) => isOverdue(lead, followUp, now)) : []),
    [followUp, now, searched]
  )
  const shownLeads = followUp && overdueOnly ? overdueLeads : searched

  const filtered = useMemo(
    () =>
      followUp && overdueFirst
        ? [...shownLeads].sort((a, b) => compareMostOverdueFirst(a, b, followUp))
        : sortLeadsWithSheetState(shownLeads, leadSheet.columns, sheetSort, enabledServices),
    [enabledServices, followUp, leadSheet.columns, overdueFirst, sheetSort, shownLeads]
  )

  const overdueControls = followUp
    ? {
        count: overdueLeads.length,
        only: overdueOnly,
        onOnlyChange: (only: boolean) => {
          setOverdueOnly(only)
          if (only) setOverdueFirst(true)
        },
        first: overdueFirst,
        onFirstChange: setOverdueFirst,
      }
    : undefined

  /** Offers Undo when an edit changes the status. */
  const offerStatusUndo = useCallback(
    (id: string, status: LeadStatusId | undefined) => {
      const before = leads.find((lead) => lead.id === id)
      if (!followUp || !before || !status || status === before.status) return
      setStatusUndo({ key: Date.now(), before, status })
    },
    [followUp, leads]
  )

  const handleLeadUpdate = useCallback(
    (id: string, patch: Partial<Lead>) => {
      offerStatusUndo(id, patch.status)
      updateLead(id, patch)
    },
    [offerStatusUndo, updateLead]
  )

  const undoStatusChange = useCallback(
    ({ before }: StatusUndo) => {
      setStatusUndo(null)
      updateLead(
        before.id,
        { status: before.status },
        { statusChangedAt: before.statusChangedAt, wonDate: before.wonDate }
      )
    },
    [updateLead]
  )

  const toggleAllVisibleLeads = useCallback(
    (select: boolean) => {
      setSelectedLeadIds((prev) => {
        const next = new Set(prev)
        for (const lead of filtered) {
          if (select) next.add(lead.id)
          else next.delete(lead.id)
        }
        return next
      })
    },
    [filtered]
  )

  const bulkSelection = useMemo(
    (): LeadSheetBulkSelection => ({
      selectedIds: selectedLeadIds,
      onToggle: toggleLeadSelected,
      onToggleAllVisible: toggleAllVisibleLeads,
    }),
    [selectedLeadIds, toggleAllVisibleLeads, toggleLeadSelected]
  )

  const handleBulkDelete = useCallback(async () => {
    const ids = [...selectedLeadIds]
    await deleteLeadsBulk(ids)
    exitBulkSelectMode()
  }, [deleteLeadsBulk, exitBulkSelectMode, selectedLeadIds])
  const serviceIdsEditor = useMemo(
    () => serviceIdsEditorFromSheet(leadSheet),
    [leadSheet]
  )

  const columnLayout = useLeadSheetColumnLayout({
    page: "leads",
    organizationId: organization?.id,
    columns: leadSheet.columns,
    leads: filtered,
    enabledServices,
    t,
    segmentFilter: "all",
    formSourceFilter: sheetFormSource,
    funnelFormViews,
    statusPill: followUp !== null,
  })

  const sheetViewToolbar = (
    <LeadSheetViewControls
      displayMode={columnLayout.displayMode}
      onDisplayModeChange={columnLayout.setDisplayMode}
    />
  )

  const sheetToolbarLeading =
    canBulkDeleteLeads && !bulkSelectMode ? (
      <LeadSheetToolbarMenu onBulkSelect={() => setBulkSelectMode(true)} />
    ) : null

  const bulkSelectionForTable =
    canBulkDeleteLeads && bulkSelectMode ? bulkSelection : undefined

  const handleSheetSort = useCallback((columnId: string, direction: SheetSortDirection | null) => {
    setOverdueFirst(false)
    setSheetSort(direction ? { columnId, direction } : null)
  }, [])

  const defaultSortApplied = useRef(false)
  useEffect(() => {
    if (defaultSortApplied.current || leadSheet.columns.length === 0) return
    defaultSortApplied.current = true
    const dateId = findDefaultDateColumnId(leadSheet.columns)
    if (dateId) {
      queueMicrotask(() => setSheetSort({ columnId: dateId, direction: "desc" }))
    }
  }, [leadSheet.columns])

  const pipelineStats = useMemo(() => computeLeadPipelineStats(filtered), [filtered])

  const showsNothingOverdue = followUp !== null && overdueOnly && searched.length > 0
  const leadsEmptyText = useMemo(() => {
    if (showsNothingOverdue) return t("followUpNothingOverdue")
    if (
      !dateIsAllTime &&
      !search.trim() &&
      statusFilter === "all" &&
      sheetFunnel === "all" &&
      sheetFormSource === "all" &&
      formFilter === "all" &&
      !sheetService
    ) {
      return t("leadSheetEmptyPeriod")
    }
    return t("leadSheetEmptyFiltered")
  }, [
    dateIsAllTime,
    formFilter,
    search,
    sheetFormSource,
    sheetFunnel,
    sheetService,
    showsNothingOverdue,
    statusFilter,
    t,
  ])

  function exportFiltered() {
    const headers = leadSheet.columns.map((col) => columnDisplayLabel(col, t))
    const rows = filtered.map((lead) =>
      leadSheet.columns.map((col) => {
        if (col.kind === "custom") {
          return plainCustomFieldCell(
            col.customField.fieldKey,
            lead.customFields?.[col.customField.fieldKey]
          )
        }
        switch (col.builtinKey) {
          case "date":
            return formatLeadDateTime(lead.date, lead.time)
          case "wonDate":
            return lead.status === "won" && lead.wonDate ? lead.wonDate : ""
          case "status":
            return t(leadStatusLabelKey(lead.status))
          case "segment":
            return lead.segment ? t(leadSegmentLabelKey(lead.segment)) : ""
          case "serviceIds":
            return formatServicesForDisplay(lead, enabledServices, serviceIdsEditor)
          case "salesPrice":
            return lead.salesPrice == null ? "" : String(lead.salesPrice)
          case "profit":
            return lead.profit == null ? "" : String(lead.profit)
          case "ltv":
            return lead.ltv == null ? "" : String(lead.ltv)
          case "formProgress":
            return leadFormProgressText(lead, leadSheet.template.formStepsTotal, t)
          default:
            return String(lead[col.builtinKey] ?? "")
        }
      })
    )
    downloadCsv("leads.csv", toCsv(headers, rows))
  }

  const pageHeader = (
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-xl font-medium tracking-tight sm:text-2xl">{t("leadSheetPageTitle")}</h1>
        {error === "leadsLoadError" ? (
          <LoadErrorNotice
            className="mt-2"
            message={t(error)}
            onRetry={() => void reload()}
          />
        ) : error ? (
          <p className="mt-1 text-sm text-amber-700">{t(error)}</p>
        ) : null}
      </div>
      <AddLeadDialog
        columns={leadSheet.columns}
        serviceIdsEditor={serviceIdsEditor}
        existingLeads={leads}
        onCreate={(lead) => createLead(lead)}
        trigger={
          <Button size="sm" className="shrink-0">
            <PlusIcon />
            {t("leadSheetAddLead")}
          </Button>
        }
      />
    </header>
  )

  return (
    <AdminClientRouteGate>
    <ClientCorePageShell header={pageHeader} bodyClassName="gap-6">
      {loading ? (
        <ClientBoardLoadingState variant="leads" />
      ) : (
        <ClientBoardEnter
          className="client-core-settle-stack flex min-h-0 flex-1 flex-col gap-5"
          pending={pending}
          animateEnter={animateBoardEnter}
        >
      {!sheetFocusOpen ? <LeadPipelineBar stats={pipelineStats} /> : null}

      <LeadSheetFocusShell open={sheetFocusOpen} onClose={() => setSheetFocusOpen(false)}>
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border bg-white px-4 py-2.5 sm:px-6">
            <h2 className="text-base font-medium text-foreground">{t("leadSheetPageTitle")}</h2>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={t("leadSheetFocusExit")}
              title={t("leadSheetFocusExit")}
              onClick={() => setSheetFocusOpen(false)}
            >
              <XIcon />
            </Button>
          </div>
          <LeadSheetFilterBar
            preset={view.preset}
            range={view.range}
            onPresetChange={onPresetChange}
            onCustomRange={onSheetCustomRange}
            statusCounts={statusCounts}
            statusFilter={statusFilter}
            onStatusFilterChange={setStatusFilter}
            sheetService={sheetService}
            onSheetServiceChange={setSheetService}
            sheetFunnel={sheetFunnel}
            onSheetFunnelChange={setSheetFunnel}
            enabledServices={enabledServices}
            servicesLoaded={servicesLoaded}
            search={search}
            onSearchChange={setSearch}
            dateIsAllTime={dateIsAllTime}
            earliestLeadDate={leadDateSpan.earliest}
            latestLeadDate={leadDateSpan.latest}
            onResetDate={resetDate}
            onExport={exportFiltered}
            showFormFilter={hasPartialSteps}
            formFilter={formFilter}
            onFormFilterChange={setFormFilter}
            showServiceFilter={showServiceFilter}
            showSourceFilter={showSourceFilter}
            formSourceOptions={formSourceOptions}
            sheetFormSource={sheetFormSource}
            onSheetFormSourceChange={setSheetFormSource}
            showFormSourceFilter={showFormSourceFilter}
            overdue={overdueControls}
          />
          <LeadSheetScrollArea
            className="min-h-0 flex-1"
            toolbarLeading={sheetToolbarLeading}
            toolbarStart={
              <>
                <span className="text-xs font-semibold tabular-nums text-foreground">
                  {t("leadSheetRowCount", {
                    shown: String(filtered.length),
                    total: String(leads.length),
                  })}
                </span>
                <SaveStatusBadge status={saveStatus} />
                {canBulkDeleteLeads && bulkSelectMode ? (
                  <LeadSheetBulkSelectionBar
                    selectedCount={selectedLeadIds.size}
                    bulkDeleteOpen={bulkDeleteOpen}
                    onBulkDeleteOpenChange={setBulkDeleteOpen}
                    onExitMode={exitBulkSelectMode}
                    onBulkDelete={handleBulkDelete}
                  />
                ) : null}
              </>
            }
            toolbarEnd={sheetViewToolbar}
          >
            <LeadsTable
              columns={columnLayout.visibleColumns}
              canDelete={mayDeleteLeads}
              leads={filtered}
              sheetSort={followUp && overdueFirst ? null : sheetSort}
              onSheetSort={handleSheetSort}
              emptyText={leadsEmptyText}
              onUpdate={handleLeadUpdate}
              onEdit={setEditingId}
              onDelete={(id) => {
                void deleteLead(id)
              }}
              columnLayout={columnLayout}
              detailColumns={leadSheet.columns}
              bulkSelection={bulkSelectionForTable}
              serviceIdsEditor={serviceIdsEditor}
              enabledServices={enabledServices}
            />
          </LeadSheetScrollArea>
        </div>
      </LeadSheetFocusShell>

      <section
        ref={sheetFitRef}
        style={sheetFitStyle}
        className={cn(
          "dashboard-card flex max-h-[calc(100dvh-7rem)] min-h-[24rem] flex-col overflow-hidden",
          sheetFocusOpen && "hidden"
        )}
      >
        <LeadSheetFilterBar
          preset={view.preset}
          range={view.range}
          onPresetChange={onPresetChange}
          onCustomRange={onSheetCustomRange}
          statusCounts={statusCounts}
          statusFilter={statusFilter}
          onStatusFilterChange={setStatusFilter}
          sheetService={sheetService}
          onSheetServiceChange={setSheetService}
          sheetFunnel={sheetFunnel}
          onSheetFunnelChange={setSheetFunnel}
          enabledServices={enabledServices}
          servicesLoaded={servicesLoaded}
          search={search}
          onSearchChange={setSearch}
          dateIsAllTime={dateIsAllTime}
          earliestLeadDate={leadDateSpan.earliest}
          latestLeadDate={leadDateSpan.latest}
          onResetDate={resetDate}
          onExport={exportFiltered}
          showFormFilter={hasPartialSteps}
          formFilter={formFilter}
          onFormFilterChange={setFormFilter}
          showServiceFilter={showServiceFilter}
          showSourceFilter={showSourceFilter}
          formSourceOptions={formSourceOptions}
          sheetFormSource={sheetFormSource}
          onSheetFormSourceChange={setSheetFormSource}
          showFormSourceFilter={showFormSourceFilter}
          overdue={overdueControls}
          focusOpen={false}
          onToggleFocus={() => setSheetFocusOpen(true)}
        />
        <div className="hidden min-h-0 flex-1 flex-col md:flex">
          <LeadSheetScrollArea
            toolbarLeading={sheetToolbarLeading}
            toolbarStart={
              <>
                <span className="text-xs font-semibold tabular-nums text-foreground">
                  {t("leadSheetRowCount", {
                    shown: String(filtered.length),
                    total: String(leads.length),
                  })}
                </span>
                <SaveStatusBadge status={saveStatus} />
                {canBulkDeleteLeads && bulkSelectMode ? (
                  <LeadSheetBulkSelectionBar
                    selectedCount={selectedLeadIds.size}
                    bulkDeleteOpen={bulkDeleteOpen}
                    onBulkDeleteOpenChange={setBulkDeleteOpen}
                    onExitMode={exitBulkSelectMode}
                    onBulkDelete={handleBulkDelete}
                  />
                ) : null}
              </>
            }
            toolbarEnd={sheetViewToolbar}
          >
            <LeadsTable
              columns={columnLayout.visibleColumns}
              canDelete={mayDeleteLeads}
              leads={filtered}
              sheetSort={followUp && overdueFirst ? null : sheetSort}
              onSheetSort={handleSheetSort}
              emptyText={leadsEmptyText}
              onUpdate={handleLeadUpdate}
              onEdit={setEditingId}
              onDelete={(id) => {
                void deleteLead(id)
              }}
              columnLayout={columnLayout}
              detailColumns={leadSheet.columns}
              bulkSelection={bulkSelectionForTable}
              serviceIdsEditor={serviceIdsEditor}
              enabledServices={enabledServices}
            />
          </LeadSheetScrollArea>
          <LeadPipelineFooter stats={pipelineStats} />
        </div>
        <div className="flex min-h-0 flex-1 flex-col md:hidden">
          <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-2">
            <span className="text-xs font-semibold tabular-nums text-foreground">
              {t("leadSheetRowCount", {
                shown: String(filtered.length),
                total: String(leads.length),
              })}
            </span>
          </div>
          <LeadCardList
            leads={filtered}
            emptyText={leadsEmptyText}
            onEdit={setEditingId}
            onStatusChange={
              followUp ? (id, status) => handleLeadUpdate(id, { status }) : undefined
            }
          />
        </div>
      </section>
      {editingLead ? (
        <EditLeadDialog
          key={editingLead.id}
          columns={leadSheet.columns}
          existingLeads={leads}
          lead={editingLead}
          onSave={async (patch) => {
            const saved = await saveLead(editingLead.id, patch)
            offerStatusUndo(editingLead.id, patch.status)
            return saved
          }}
          onClose={() => setEditingId(null)}
        />
      ) : null}
      {followUp ? (
        <UndoStatusToast undo={statusUndo} onUndo={undoStatusChange} onDone={clearStatusUndo} />
      ) : null}
        </ClientBoardEnter>
      )}
    </ClientCorePageShell>
    </AdminClientRouteGate>
  )
}

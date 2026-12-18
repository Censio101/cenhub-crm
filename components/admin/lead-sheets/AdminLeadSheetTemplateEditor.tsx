"use client"

import Link from "next/link"
import { Suspense, useEffect, useMemo, useState } from "react"
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core"
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable"
import { SearchIcon } from "lucide-react"

import { ConfirmDialog } from "@/components/admin/ConfirmDialog"
import {
  AddFieldToTemplateDialog,
  type FieldRef,
} from "@/components/admin/lead-sheets/AddFieldToTemplateDialog"
import type { NewColumnValues } from "@/components/admin/lead-sheets/NewColumnForm"
import { LeadSheetTemplateEditorSkeleton } from "@/components/admin/lead-sheets/LeadSheetsPanelSkeletons"
import {
  SortableLeadSheetColumnRow,
  StaticLeadSheetColumnRow,
  type LeadSheetColumn,
} from "@/components/admin/lead-sheets/LeadSheetColumnRow"
import {
  TemplateDetailsDialog,
  type TemplateDetailsValues,
} from "@/components/admin/lead-sheets/TemplateDetailsDialog"
import { PartialStepsCard, type PartialStepsValue } from "@/components/admin/lead-sheets/PartialStepsCard"
import { ShowFieldToClientDialog } from "@/components/admin/lead-sheets/ShowFieldToClientDialog"
import { TemplateSummaryCard } from "@/components/admin/lead-sheets/TemplateSummaryCard"
import { adminOutlineButtonClass, adminSectionCardClass } from "@/components/admin/admin-ui-styles"
import { adminClientSettingsSectionPath } from "@/lib/admin/admin-routes"
import { useLanguage } from "@/components/i18n/LanguageProvider"
import { FormNoticeStack } from "@/components/ui/form-notice"
import { adminFormNoticeDefaults } from "@/lib/admin/form-notice-defaults"
import { invalidateLeadSheetsTemplatesCache } from "@/lib/data/lead-sheets-hub-cache"
import { isColumnLocked } from "@/lib/lead-sheet/client-visibility"
import { activeSheetColumns } from "@/lib/lead-sheet/form-steps"
import { columnDisplayLabel } from "@/lib/lead-sheet/column-display-label"
import { formatClientNames } from "@/components/admin/lead-sheets/template-usage"
import type {
  BusinessCategory,
  LeadSheetCustomFieldDef,
  ResolvedLeadSheetConfig,
  TemplateClientRef,
} from "@/lib/lead-sheet/types"
import { templateHasNotesLikeColumn } from "@/lib/lead-sheet/ensure-notes-column"
import { shouldUseNotesTextareaField } from "@/lib/lead-sheet/notes-field"
import { isInternalQualityField } from "@/lib/lead-sheet/quality"
import { cn } from "cn"

type Props = {
  templateId: string
  initial: ResolvedLeadSheetConfig
  categories: BusinessCategory[]
  clientSlug?: string | null
  /** When set, back link from client-context banner uses this href. */
  clientBackHref?: string | null
  /** Hide workspace chrome; used on `/admin/clients/.../lead-sheet/custom`. */
  embeddedInClientSettings?: boolean
  /** Clients on this template — drives "Used by" and shared-change warnings. */
  usageClients?: TemplateClientRef[]
}

/** Parses a JSON error body without throwing on empty / non-JSON responses. */
async function readJson(res: Response): Promise<Record<string, unknown>> {
  try {
    return (await res.json()) as Record<string, unknown>
  } catch {
    return {}
  }
}

function columnStamp(columns: ResolvedLeadSheetConfig["columns"]) {
  return columns
    .map((col) => {
      const formatted = col.kind === "custom" && col.formattedView ? "1" : "0"
      return `${col.id}:${col.hiddenForClient ? "1" : "0"}:${formatted}`
    })
    .join("|")
}

/** Keeps unsaved order, hide, and formatted-view edits, and inserts columns the server just added. */
function overlayLocalColumnEdits(
  localColumns: ResolvedLeadSheetConfig["columns"],
  serverColumns: ResolvedLeadSheetConfig["columns"],
  baselineColumns: ResolvedLeadSheetConfig["columns"]
) {
  const baselineIds = new Set(baselineColumns.map((col) => col.id))
  const localIds = new Set(localColumns.map((col) => col.id))
  const serverById = new Map(serverColumns.map((col) => [col.id, col]))
  const result: ResolvedLeadSheetConfig["columns"] = []
  for (const col of localColumns) {
    const server = serverById.get(col.id)
    if (!server) continue
    if (col.kind === "custom" && server.kind === "custom") {
      result.push({ ...server, hiddenForClient: col.hiddenForClient, formattedView: col.formattedView })
    } else {
      result.push({ ...server, hiddenForClient: col.hiddenForClient })
    }
  }
  for (const serverCol of serverColumns) {
    if (localIds.has(serverCol.id) || baselineIds.has(serverCol.id)) continue
    const index = serverColumns.findIndex((col) => col.id === serverCol.id)
    let insertAt = result.length
    for (let i = index - 1; i >= 0; i--) {
      const at = result.findIndex((col) => col.id === serverColumns[i]?.id)
      if (at >= 0) {
        insertAt = at + 1
        break
      }
    }
    if (insertAt === result.length) {
      for (let i = index + 1; i < serverColumns.length; i++) {
        const at = result.findIndex((col) => col.id === serverColumns[i]?.id)
        if (at >= 0) {
          insertAt = at
          break
        }
      }
    }
    result.splice(insertAt, 0, serverCol)
  }
  return result
}

function EditorContent({
  templateId,
  initial,
  categories,
  clientSlug,
  clientBackHref,
  embeddedInClientSettings,
  usageClients,
}: Props) {
  const { t } = useLanguage()
  const [config, setConfig] = useState(initial)
  const [baseline, setBaseline] = useState(initial)
  const sharedClients = config.template.organizationId ? undefined : usageClients
  const [detailsOpen, setDetailsOpen] = useState(false)
  const isSystemDefault = config.template.isSystemDefault
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [columnSearch, setColumnSearch] = useState("")
  const [addAfterId, setAddAfterId] = useState<string | null>(null)
  const [removeTarget, setRemoveTarget] = useState<LeadSheetColumn | null>(null)
  const [showToClientField, setShowToClientField] = useState<{ id: string; label: string } | null>(
    null
  )
  /** Column ids with a request in flight — only those rows are disabled. */
  const [busyIds, setBusyIds] = useState<ReadonlySet<string>>(() => new Set())
  const [savingColumns, setSavingColumns] = useState(false)
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )

  // The Form steps column is listed only while its own switch is on.
  const listedColumns = useMemo(() => activeSheetColumns(config), [config])
  const columnsDirty = columnStamp(config.columns) !== columnStamp(baseline.columns)
  const columnIds = useMemo(() => config.columns.map((c) => c.id), [config.columns])
  const listedColumnIds = useMemo(() => listedColumns.map((c) => c.id), [listedColumns])
  const usedBuiltinKeys = useMemo(
    () => new Set(config.columns.flatMap((c) => (c.kind === "builtin" ? [c.builtinKey] : []))),
    [config.columns]
  )

  const filteredColumns = useMemo(() => {
    const q = columnSearch.trim().toLowerCase()
    if (!q) return listedColumns
    return listedColumns.filter((col) => columnDisplayLabel(col, t).toLowerCase().includes(q))
  }, [listedColumns, columnSearch, t])

  function setRowBusy(id: string, isBusy: boolean) {
    setBusyIds((prev) => {
      const next = new Set(prev)
      if (isBusy) next.add(id)
      else next.delete(id)
      return next
    })
  }

  /** Applies a server response, keeping unsaved column edits on screen. */
  function applyServerConfig(data: ResolvedLeadSheetConfig) {
    if (!columnsDirty) {
      setConfig(data)
      setBaseline(data)
      return
    }
    setBaseline(data)
    setConfig((prev) => ({
      ...data,
      columns: overlayLocalColumnEdits(prev.columns, data.columns, baseline.columns),
    }))
  }

  async function patchTemplate(body: Record<string, unknown>) {
    const res = await fetch(`/api/admin/lead-sheet-templates/${templateId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
    if (!res.ok) throw new Error("patch")
    return (await res.json()) as ResolvedLeadSheetConfig
  }

  /** Saves name and industry tags in one request. Returns an error message or `null`. */
  async function saveDetails(values: TemplateDetailsValues): Promise<string | null> {
    try {
      const data = await patchTemplate({
        ...(isSystemDefault ? {} : { name: values.name }),
        categoryIds: values.categoryIds,
      })
      applyServerConfig(data)
      invalidateLeadSheetsTemplatesCache()
      setDetailsOpen(false)
      setNotice(t("leadSheetAssignmentSaved"))
      return null
    } catch {
      return t("leadSheetsLoadError")
    }
  }

  /**
   * Saves the two separate switches (partial steps, steps column) and the optional shared total.
   * The total only applies while both are on.
   */
  async function savePartialSteps(next: PartialStepsValue): Promise<string | null> {
    try {
      const data = await patchTemplate({
        formPartialSteps: next.partial,
        formStepsColumn: next.column,
        formStepsTotal: next.partial && next.column ? next.total : null,
      })
      applyServerConfig(data)
      invalidateLeadSheetsTemplatesCache()
      setNotice(t(next.partial || next.column ? "partialStepsSaved" : "partialStepsOff"))
      return null
    } catch {
      return t("leadSheetsLoadError")
    }
  }

  /** Shows or hides a column on the client dashboard. Saved with the column Save button. */
  function toggleHidden(col: LeadSheetColumn) {
    setConfig((prev) => ({
      ...prev,
      columns: prev.columns.map((item) =>
        item.id === col.id ? { ...item, hiddenForClient: !item.hiddenForClient } : item
      ),
    }))
  }

  async function setServiceIdsEditor(
    col: LeadSheetColumn,
    editor: "picker" | "text"
  ) {
    setRowBusy(col.id, true)
    setError(null)
    try {
      const res = await fetch(`/api/admin/lead-sheet-templates/${templateId}/columns/${col.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ serviceIdsEditor: editor }),
      })
      const data = await readJson(res)
      if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Failed")
      applyServerConfig(data as unknown as ResolvedLeadSheetConfig)
    } catch (e) {
      const message = e instanceof Error ? e.message : t("leadSheetsLoadError")
      setError(message)
      throw e instanceof Error ? e : new Error(message)
    } finally {
      setRowBusy(col.id, false)
    }
  }

  /** Switches the formatted list view on or off. Saved with the column Save button. */
  function setFormattedView(col: LeadSheetColumn, enabled: boolean) {
    setConfig((prev) => ({
      ...prev,
      columns: prev.columns.map((item) =>
        item.id === col.id && item.kind === "custom" ? { ...item, formattedView: enabled } : item
      ),
    }))
  }

  function onDragEnd(event: DragEndEvent) {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const oldIndex = columnIds.indexOf(String(active.id))
    const newIndex = columnIds.indexOf(String(over.id))
    if (oldIndex < 0 || newIndex < 0) return
    const previous = config.columns
    const nextColumns = arrayMove(previous, oldIndex, newIndex)
    setConfig({ ...config, columns: nextColumns })
  }

  async function saveColumnEdits() {
    if (savingColumns || !columnsDirty) return
    setSavingColumns(true)
    setError(null)
    try {
      const removed = baseline.columns.filter((col) => !config.columns.some((item) => item.id === col.id))
      for (const col of removed) {
        const res = await fetch(`/api/admin/lead-sheet-templates/${templateId}/columns/${col.id}`, {
          method: "DELETE",
        })
        const data = await readJson(res)
        if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Failed")
      }
      for (const col of config.columns) {
        const prev = baseline.columns.find((item) => item.id === col.id)
        if (!prev) continue
        if (Boolean(prev.hiddenForClient) !== Boolean(col.hiddenForClient)) {
          const res = await fetch(`/api/admin/lead-sheet-templates/${templateId}/columns/${col.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ hiddenForClient: Boolean(col.hiddenForClient) }),
          })
          const data = await readJson(res)
          if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Failed")
        }
        if (
          prev.kind === "custom" &&
          col.kind === "custom" &&
          Boolean(prev.formattedView) !== Boolean(col.formattedView)
        ) {
          const res = await fetch(`/api/admin/lead-sheet-templates/${templateId}/columns/${col.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ formattedView: col.formattedView === true }),
          })
          const data = await readJson(res)
          if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Failed")
        }
      }
      const res = await fetch(`/api/admin/lead-sheet-templates/${templateId}/columns`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderedColumnIds: config.columns.map((col) => col.id) }),
      })
      const data = await readJson(res)
      if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Failed")
      const next = data as unknown as ResolvedLeadSheetConfig
      setConfig(next)
      setBaseline(next)
      invalidateLeadSheetsTemplatesCache()
      setNotice(t("leadSheetsColumnsSaved"))
    } catch (e) {
      setError(e instanceof Error ? e.message : t("leadSheetsLoadError"))
    } finally {
      setSavingColumns(false)
    }
  }

  /** Returns an error message for the dialog, or `null` when the field was added. */
  async function addFieldAfter(
    afterColumnId: string,
    field: FieldRef,
    noticeKey: "leadSheetsFieldAdded" | "leadSheetsFieldReused" = "leadSheetsFieldAdded"
  ): Promise<string | null> {
    try {
      const res = await fetch(`/api/admin/lead-sheet-templates/${templateId}/columns`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ afterColumnId, ...field }),
      })
      const data = await readJson(res)
      if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Failed")
      applyServerConfig(data as unknown as ResolvedLeadSheetConfig)
      setAddAfterId(null)
      setNotice(t(noticeKey))
      return null
    } catch (e) {
      return e instanceof Error ? e.message : t("leadSheetsLoadError")
    }
  }

  async function attachLibraryFieldByKey(
    afterColumnId: string,
    fieldKey: string,
    values: NewColumnValues
  ): Promise<string | null> {
    if (
      shouldUseNotesTextareaField(values.label, fieldKey) &&
      templateHasNotesLikeColumn(config)
    ) {
      return t("leadSheetsNotesAlreadyOnSheet")
    }
    if (
      isInternalQualityField(fieldKey, values.label) &&
      config.columns.some(
        (col) =>
          col.kind === "custom" &&
          isInternalQualityField(col.customField.fieldKey, col.customField.label)
      )
    ) {
      return t("leadSheetsQualityAlreadyOnSheet")
    }
    const libRes = await fetch(`/api/admin/lead-sheet-fields?key=${encodeURIComponent(fieldKey)}`)
    const libData = await readJson(libRes)
    if (!libRes.ok) {
      return t("leadSheetsFieldKeyTaken")
    }
    const field = (libData as { field?: LeadSheetCustomFieldDef }).field
    if (!field) return t("leadSheetsFieldKeyTaken")
    const alreadyOnSheet = config.columns.some(
      (col) => col.kind === "custom" && col.customField.id === field.id
    )
    if (alreadyOnSheet) {
      return t("leadSheetsFieldAlreadyOnTemplate")
    }
    if (Boolean(field.adminOnly) !== values.adminOnly) {
      return t(
        field.adminOnly ? "leadSheetsFieldKeyTakenAdminOnly" : "leadSheetsFieldKeyTakenVisible"
      ).replace("{key}", fieldKey)
    }
    // The existing field keeps its type, options, and label. Only this template gains the column.
    return addFieldAfter(afterColumnId, { customFieldId: field.id }, "leadSheetsFieldReused")
  }

  async function createFieldAndAdd(
    afterColumnId: string,
    values: NewColumnValues
  ): Promise<string | null> {
    try {
      const createRes = await fetch("/api/admin/lead-sheet-fields", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          label: values.label,
          fieldType: values.fieldType,
          fieldKey: values.fieldKey,
          config: values.options
            ? { options: values.options, multiple: values.multiple === true }
            : undefined,
          adminOnly: values.adminOnly,
        }),
      })
      const createData = await readJson(createRes)
      if (!createRes.ok) {
        const code = createData.code
        if (code === "field_key_taken") {
          return attachLibraryFieldByKey(afterColumnId, values.fieldKey, values)
        }
        throw new Error(typeof createData.error === "string" ? createData.error : "Failed")
      }
      const field = (createData as { field: LeadSheetCustomFieldDef }).field
      return addFieldAfter(afterColumnId, { customFieldId: field.id })
    } catch (e) {
      return e instanceof Error ? e.message : t("leadSheetsLoadError")
    }
  }

  function confirmRemove() {
    const target = removeTarget
    if (!target) return
    setConfig((prev) => ({ ...prev, columns: prev.columns.filter((col) => col.id !== target.id) }))
    setRemoveTarget(null)
  }

  useEffect(() => {
    if (!columnsDirty) return
    const onLeave = (event: BeforeUnloadEvent) => {
      event.preventDefault()
    }
    const onClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return
      }
      const anchor = (event.target as Element | null)?.closest?.("a")
      if (!anchor || anchor.target === "_blank" || anchor.hasAttribute("download")) return
      const href = anchor.getAttribute("href")
      if (!href || href.startsWith("#")) return
      const next = new URL(anchor.href, window.location.href)
      if (
        next.origin === window.location.origin &&
        next.pathname === window.location.pathname &&
        next.search === window.location.search
      ) {
        return
      }
      if (window.confirm(t("leadSheetsUnsavedColumns"))) return
      event.preventDefault()
      event.stopPropagation()
    }
    window.addEventListener("beforeunload", onLeave)
    document.addEventListener("click", onClick, true)
    return () => {
      window.removeEventListener("beforeunload", onLeave)
      document.removeEventListener("click", onClick, true)
    }
  }, [columnsDirty, t])

  function canRemoveColumn(col: LeadSheetColumn) {
    return !isColumnLocked(col)
  }

  function rowProps(col: LeadSheetColumn) {
    return {
      col,
      busy: busyIds.has(col.id),
      canRemove: canRemoveColumn(col),
      canAdd: true,
      canToggleHidden: !config.template.organizationId,
      onAddAfter: () => setAddAfterId(col.id),
      onRemove: () => setRemoveTarget(col),
      onToggleHidden: () => void toggleHidden(col),
      onServiceIdsEditorChange:
        col.kind === "builtin" && col.builtinKey === "serviceIds"
          ? (editor: "picker" | "text") => void setServiceIdsEditor(col, editor)
          : undefined,
      onFormattedViewChange:
        col.kind === "custom" && col.customField.fieldType === "textarea"
          ? (enabled: boolean) => void setFormattedView(col, enabled)
          : undefined,
      onShowToClient:
        col.kind === "custom" && col.customField.adminOnly
          ? () => setShowToClientField({ id: col.customField.id, label: col.customField.label })
          : undefined,
    }
  }

  /** Marks the field visible in the editor (draft and saved copy) once the server confirms. */
  function markFieldVisible(fieldId: string) {
    const release = (columns: LeadSheetColumn[]): LeadSheetColumn[] =>
      columns.map((item) =>
        item.kind === "custom" && item.customField.id === fieldId
          ? { ...item, customField: { ...item.customField, adminOnly: false } }
          : item
      )
    setConfig((prev) => ({ ...prev, columns: release(prev.columns) }))
    setBaseline((prev) => ({ ...prev, columns: release(prev.columns) }))
    invalidateLeadSheetsTemplatesCache()
  }

  const addAfterColumn = addAfterId ? config.columns.find((c) => c.id === addAfterId) : null

  const backHref =
    clientBackHref ?? (clientSlug ? adminClientSettingsSectionPath(clientSlug, "lead-sheet") : null)

  return (
    <div
      className={cn(
        "mx-auto flex w-full flex-col gap-6",
        embeddedInClientSettings ? "max-w-none" : "max-w-4xl"
      )}
    >
      {clientSlug && !embeddedInClientSettings ? (
        <div
          className={cn(
            adminSectionCardClass,
            "flex flex-col gap-2 border-primary/20 bg-primary/5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
          )}
        >
          <p className="text-sm text-foreground">{t("leadSheetsEditorClientContextBanner")}</p>
          {backHref ? (
            <Link
              href={backHref}
              className={cn(
                "inline-flex h-9 shrink-0 items-center rounded-md px-3 text-sm font-medium",
                adminOutlineButtonClass
              )}
            >
              {t("leadSheetsEditorBackToClientLeadSheet")}
            </Link>
          ) : null}
        </div>
      ) : null}

      <TemplateSummaryCard
        name={config.template.name}
        categoryIds={config.template.categoryIds ?? []}
        categories={categories}
        isSystemDefault={isSystemDefault}
        usageCount={sharedClients?.length}
        headingAs={embeddedInClientSettings ? "h2" : "h1"}
        onEdit={() => setDetailsOpen(true)}
      />

      <PartialStepsCard
        key={`${config.template.formPartialSteps ? "on" : "off"}-${config.template.formStepsColumn ? "on" : "off"}-${config.template.formStepsTotal ?? "none"}`}
        partialOn={config.template.formPartialSteps === true}
        columnOn={config.template.formStepsColumn === true}
        total={config.template.formStepsTotal ?? null}
        onSave={savePartialSteps}
      />

      <FormNoticeStack
        error={error}
        success={notice}
        onDismissError={() => setError(null)}
        onDismissSuccess={() => setNotice(null)}
        dismissLabel={t("noticeDismiss")}
        size={adminFormNoticeDefaults.size}
        successAutoDismissMs={adminFormNoticeDefaults.quickSuccessAutoDismissMs}
        errorAutoDismissMs={adminFormNoticeDefaults.errorAutoDismissMs}
      />

      <section className="space-y-3" aria-labelledby="lead-sheet-columns-heading">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h2
              id="lead-sheet-columns-heading"
              className="flex items-center gap-2 text-sm font-semibold"
            >
              {t("leadSheetsEditorColumns")}
              <span className="rounded-full bg-[#f3ebe3] px-2 py-0.5 text-xs font-medium tabular-nums text-muted-foreground">
                {listedColumns.length}
              </span>
              {columnsDirty ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-950">
                  <span className="size-1.5 rounded-full bg-amber-500" aria-hidden="true" />
                  {t("leadSheetsUnsavedBadge")}
                </span>
              ) : null}
            </h2>
            <p className="text-xs text-muted-foreground">
              {columnSearch.trim()
                ? t("leadSheetsEditorColumnsReorderPaused")
                : isSystemDefault
                  ? t("leadSheetsStandardEditorColumnsHint")
                  : t("leadSheetDragToReorder")}
            </p>
          </div>
          <label className="relative block w-full sm:w-64">
            <SearchIcon
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <input
              type="search"
              className="h-9 w-full rounded-xl border border-[#d3c3b2] bg-white pl-9 pr-3 text-sm outline-none placeholder:text-muted-foreground/60 focus:border-primary focus:ring-2 focus:ring-primary/15"
              placeholder={t("leadSheetsEditorColumnsSearch")}
              value={columnSearch}
              onChange={(e) => setColumnSearch(e.target.value)}
            />
          </label>
        </div>

        <div className="space-y-2">
          {columnSearch.trim() && filteredColumns.length === 0 ? (
            <p
              className={cn(
                adminSectionCardClass,
                "px-4 py-6 text-center text-sm text-muted-foreground"
              )}
            >
              {t("leadSheetsEditorColumnsSearchEmpty")}
            </p>
          ) : null}
          {columnSearch.trim() ? (
            <div className="grid gap-2">
              {filteredColumns.map((col) => (
                <StaticLeadSheetColumnRow key={col.id} {...rowProps(col)} />
              ))}
            </div>
          ) : (
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
              <SortableContext items={listedColumnIds} strategy={verticalListSortingStrategy}>
                <div className="grid gap-2">
                  {listedColumns.map((col) => (
                    <SortableLeadSheetColumnRow key={col.id} {...rowProps(col)} />
                  ))}
                </div>
              </SortableContext>
            </DndContext>
          )}
        </div>

        <div className="flex flex-col gap-3 rounded-2xl border border-[#e8e0d8] bg-[#faf8f6] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="min-h-5 text-[13px]" role="status">
            {columnsDirty ? (
              <span className="inline-flex items-center gap-2 font-medium text-amber-900">
                <span className="size-2 rounded-full bg-amber-500" aria-hidden="true" />
                {t("leadSheetsUnsavedColumnsHint")}
              </span>
            ) : (
              <span className="text-muted-foreground">{t("leadSheetsColumnsInSync")}</span>
            )}
          </p>
          <button
            type="button"
            className="h-9 shrink-0 rounded-xl bg-primary px-4 text-sm font-medium text-white disabled:opacity-50"
            disabled={!columnsDirty || savingColumns}
            onClick={() => void saveColumnEdits()}
          >
            {t("leadSheetsSaveColumns")}
          </button>
        </div>
      </section>

      {detailsOpen ? (
        <TemplateDetailsDialog
          initial={{
            name: config.template.name,
            categoryIds: config.template.categoryIds ?? [],
          }}
          categories={categories}
          isSystemDefault={isSystemDefault}
          onSave={saveDetails}
          onClose={() => setDetailsOpen(false)}
        />
      ) : null}

      {addAfterColumn ? (
        <AddFieldToTemplateDialog
          usedBuiltinKeys={usedBuiltinKeys}
          sharedNote={
            sharedClients && sharedClients.length > 0
              ? t("leadSheetsSharedAddNote").replace(
                  "{clients}",
                  formatClientNames(sharedClients, t)
                )
              : null
          }
          onPick={(field) => addFieldAfter(addAfterColumn.id, field)}
          onCreateAndAdd={(values) => createFieldAndAdd(addAfterColumn.id, values)}
          onClose={() => setAddAfterId(null)}
        />
      ) : null}

      {showToClientField ? (
        <ShowFieldToClientDialog
          field={showToClientField}
          onShown={(field) => {
            markFieldVisible(field.id)
            setShowToClientField(null)
            setNotice(t("leadSheetsShowFieldDone").replace("{name}", field.label))
          }}
          onClose={() => setShowToClientField(null)}
        />
      ) : null}

      {removeTarget ? (
        <ConfirmDialog
          destructive
          title={t("leadSheetsRemoveColumnTitle").replace(
            "{name}",
            columnDisplayLabel(removeTarget, t)
          )}
          message={
            sharedClients && sharedClients.length > 0
              ? `${t("leadSheetsRemoveColumnBody")} ${t("leadSheetsSharedRemoveNote").replace(
                  "{clients}",
                  formatClientNames(sharedClients, t)
                )}`
              : t("leadSheetsRemoveColumnBody")
          }
          confirmLabel={t("leadSheetsRemoveColumn")}
          busy={busyIds.has(removeTarget.id)}
          onConfirm={() => void confirmRemove()}
          onClose={() => setRemoveTarget(null)}
        />
      ) : null}
    </div>
  )
}

export function AdminLeadSheetTemplateEditor(props: Props) {
  const { t } = useLanguage()
  return (
    <Suspense
      fallback={
        <>
          <p className="sr-only">{t("leadSheetsLoading")}</p>
          <LeadSheetTemplateEditorSkeleton
            embedded={props.embeddedInClientSettings}
            showClientBanner={Boolean(props.clientSlug) && !props.embeddedInClientSettings}
          />
        </>
      }
    >
      <EditorContent {...props} />
    </Suspense>
  )
}

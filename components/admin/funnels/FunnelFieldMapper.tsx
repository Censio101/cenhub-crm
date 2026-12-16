"use client"

import { useMemo, useState } from "react"
import {
  AlertTriangleIcon,
  Loader2Icon,
  PlusIcon,
  SparklesIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react"

import { adminOutlineButtonClass } from "@/components/admin/admin-ui-styles"
import { FunnelServiceValueMap } from "@/components/admin/funnels/FunnelServiceValueMap"
import { FunnelTestPanel } from "@/components/admin/funnels/FunnelTestPanel"
import { WebhookServicesReference } from "@/components/admin/funnels/WebhookServicesReference"
import { fieldTypeLabelKey } from "@/components/admin/lead-sheets/field-type-meta"
import { useLanguage } from "@/components/i18n/LanguageProvider"
import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  FUNNEL_SERVICE_TARGET_PREFIX,
  FUNNEL_TARGET_PREFIX,
  canCombineFunnelSources,
  findDanglingCustomTargets,
  findDanglingServiceTargets,
  funnelServiceTargetSlug,
} from "@/lib/lead-sheet/mapping-review"
import {
  STANDARD_WEBHOOK_FIELDS,
  webhookStandardFieldMapLabel,
  type WebhookCustomFieldSpec,
  type WebhookServiceSpec,
} from "@/lib/lead-sheet/webhook-spec"
import { flattenPayloadPaths, suggestMappings, type PayloadPath } from "@/lib/leads/payload-paths"
import {
  MAX_COMBINED_PATHS,
  combinedPathParts,
  getByPath,
  joinCombinedPaths,
  readMappedValue,
  splitCombinedPaths,
} from "@/lib/leads/source-path"
import type { ServiceIdsEditor } from "@/lib/lead-sheet/types"
import type { ClientService, Service } from "@/lib/services/types"

type Mapping = Record<string, string>

type CatalogService = Pick<Service, "id" | "slug" | "nameDa" | "nameEn">

type Props = {
  slug: string
  funnelId: string
  savedMapping: Mapping
  customFields: WebhookCustomFieldSpec[]
  standardFieldKeys: readonly string[]
  /** The captured body, or null when there is none yet (paths can still be typed). */
  sample: Record<string, unknown> | null
  webhookServices?: readonly WebhookServiceSpec[]
  serviceCatalog?: readonly CatalogService[]
  enabledServices?: readonly ClientService[]
  serviceIdsEditor?: ServiceIdsEditor
  onSaved: (mapping: Mapping) => void
}

const NONE = "__none__"
const MANUAL = "__manual__"

const inputClass =
  "h-9 w-full rounded-lg border border-[#d3c3b2] bg-white px-2.5 font-mono text-xs outline-none placeholder:text-muted-foreground/60 focus:border-primary focus:ring-2 focus:ring-primary/15"

const RECOMMENDED = new Set(["fullName", "email", "phone"])

/** Hint for manual JSON path entry — same name when sender uses CRM keys (e.g. Kalundborg plugin). */
function mapPathPlaceholder(target: string): string {
  if (target === "formStatus") return "formStatus"
  if (target === "stepsCompleted") return "stepsCompleted"
  if (target === "externalId") return "externalId"
  if (target.startsWith(FUNNEL_TARGET_PREFIX)) {
    return target.slice(FUNNEL_TARGET_PREFIX.length)
  }
  return target
}

function cleaned(mapping: Mapping): Mapping {
  return Object.fromEntries(
    Object.entries(mapping)
      .map(([target, source]) => [target, joinCombinedPaths(splitCombinedPaths(source))] as const)
      .filter(([, source]) => source.length > 0)
  )
}

function sameMapping(a: Mapping, b: Mapping) {
  const left = cleaned(a)
  const right = cleaned(b)
  const keys = new Set([...Object.keys(left), ...Object.keys(right)])
  return [...keys].every((key) => left[key] === right[key])
}

/** Mount with a `key` that changes when the saved mapping changes, so the draft resets. */
export function FunnelFieldMapper({
  slug,
  funnelId,
  savedMapping,
  customFields,
  standardFieldKeys,
  sample,
  webhookServices = [],
  serviceCatalog = [],
  enabledServices = [],
  serviceIdsEditor = "picker",
  onSaved,
}: Props) {
  const { t } = useLanguage()
  const [draft, setDraft] = useState<Mapping>(() => ({ ...savedMapping }))
  const [manual, setManual] = useState<ReadonlySet<string>>(() => new Set())
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  const { paths, truncated } = useMemo(
    () => (sample ? flattenPayloadPaths(sample) : { paths: [] as PayloadPath[], truncated: false }),
    [sample]
  )
  const pathByKey = useMemo(() => new Map(paths.map((entry) => [entry.path, entry])), [paths])

  const serviceSlugs = useMemo(() => webhookServices.map((service) => service.id), [webhookServices])

  const allowedStandard = useMemo(() => new Set(standardFieldKeys), [standardFieldKeys])

  const targets = useMemo(
    () => [
      ...STANDARD_WEBHOOK_FIELDS.filter(
        (field) => field.key !== "serviceIds" && allowedStandard.has(field.key)
      ).map((field) => ({
        target: field.key,
        custom: null as WebhookCustomFieldSpec | null,
        names: [] as string[],
      })),
      ...(allowedStandard.has("serviceIds")
        ? [{ target: "serviceIds", custom: null, names: [] as string[] }]
        : []),
      ...customFields.map((field) => ({
        target: `${FUNNEL_TARGET_PREFIX}${field.key}`,
        custom: field,
        names: [field.key, field.label],
      })),
    ],
    [allowedStandard, customFields]
  )

  const customKeys = useMemo(() => customFields.map((f) => f.key), [customFields])
  const danglingKeys = useMemo(
    () => findDanglingCustomTargets(draft, FUNNEL_TARGET_PREFIX, customKeys),
    [draft, customKeys]
  )
  const danglingServiceSlugs = useMemo(
    () => findDanglingServiceTargets(draft, serviceSlugs),
    [draft, serviceSlugs]
  )
  const dirty = !sameMapping(draft, savedMapping)
  const endpoint = `/api/admin/organizations/${slug}/funnels/${funnelId}`

  function setSource(target: string, value: string) {
    setDraft((current) => ({ ...current, [target]: value }))
    setSaved(false)
    setError(null)
  }

  function setPart(target: string, index: number, value: string) {
    const parts = combinedPathParts(draft[target] ?? "")
    parts[index] = value
    setSource(target, joinCombinedPaths(parts))
  }

  function addPart(target: string) {
    setSource(target, joinCombinedPaths([...combinedPathParts(draft[target] ?? ""), ""]))
  }

  function removePart(target: string, index: number) {
    const parts = combinedPathParts(draft[target] ?? "")
    parts.splice(index, 1)
    setSource(target, joinCombinedPaths(parts))
    setManual((currentSet) => {
      const next = new Set(currentSet)
      for (const key of currentSet) if (key.startsWith(`${target}#`)) next.delete(key)
      return next
    })
  }

  function removeTarget(target: string) {
    setDraft((current) => {
      const next = { ...current }
      delete next[target]
      return next
    })
    setSaved(false)
  }

  function autoMatch() {
    const suggestions = suggestMappings(
      paths,
      targets.map(({ target, custom, names }) => ({
        target,
        names: custom ? [custom.key, custom.label] : names,
      }))
    )
    setDraft((current) => {
      const next = { ...current }
      for (const [target, path] of Object.entries(suggestions)) {
        if (!(next[target] ?? "").trim()) next[target] = path
      }
      return next
    })
    setSaved(false)
    setError(null)
  }

  async function save() {
    setSaving(true)
    setError(null)
    try {
      const nextMapping = cleaned(draft)
      if (serviceIdsEditor === "text") {
        for (const [target, source] of Object.entries(savedMapping)) {
          if (funnelServiceTargetSlug(target) && !(target in nextMapping) && source.trim()) {
            nextMapping[target] = source.trim()
          }
        }
      }
      const response = await fetch(endpoint, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fieldMapping: nextMapping }),
      })
      const data = (await response.json().catch(() => ({}))) as {
        error?: string
        funnel?: { fieldMapping?: Mapping }
      }
      if (!response.ok) throw new Error(data.error ?? t("funnelsLoadError"))
      setSaved(true)
      onSaved(data.funnel?.fieldMapping ?? cleaned(draft))
    } catch (e) {
      setError(e instanceof Error ? e.message : t("funnelsLoadError"))
    } finally {
      setSaving(false)
    }
  }

  function valueBadges(entry: PayloadPath) {
    return (
      <>
        {entry.positional ? (
          <span className="rounded bg-amber-100 px-1 py-px text-[10px] font-medium text-amber-900">
            {t("funnelMapPositional")}
          </span>
        ) : null}
        {entry.type === "list" ? (
          <span className="rounded bg-[#f3ebe3] px-1 py-px text-[10px] font-medium text-muted-foreground">
            {t("funnelMapList")}
          </span>
        ) : null}
      </>
    )
  }

  function sourceControl(target: string, index: number, current: string, title: string) {
    const manualKey = `${target}#${index}`
    const listOk = target === "serviceIds"
    const known = current ? pathByKey.get(current) : undefined
    const typing = !sample || manual.has(manualKey) || (current !== "" && !known)

    if (typing) {
      return (
        <input
          className={inputClass}
          value={current}
          placeholder={
            index === 0
              ? mapPathPlaceholder(target) || t("funnelMapPathPlaceholder")
              : t("funnelMapPathPlaceholder")
          }
          spellCheck={false}
          autoComplete="off"
          aria-label={`${title}: ${t("funnelMapPathLabel")}`}
          onChange={(e) => setPart(target, index, e.target.value)}
        />
      )
    }

    return (
      <Select
        value={current || NONE}
        onValueChange={(value) => {
          if (value === MANUAL) {
            setManual((currentSet) => new Set(currentSet).add(manualKey))
            return
          }
          setPart(target, index, value === NONE || value == null ? "" : String(value))
        }}
      >
        <SelectTrigger className="h-9 w-full min-w-0 rounded-lg border-[#d3c3b2] bg-white px-2.5 text-xs">
          <SelectValue>
            {known ? (
              <span className="flex min-w-0 items-center gap-2">
                <span className="truncate font-mono">{current}</span>
                <span className="truncate text-muted-foreground">
                  {known.preview || t("funnelMapEmpty")}
                </span>
              </span>
            ) : (
              <span className="text-muted-foreground">{t("funnelMapNone")}</span>
            )}
          </SelectValue>
        </SelectTrigger>
        <SelectContent
          alignItemWithTrigger={false}
          align="start"
          className="max-h-80"
          style={{ minWidth: "max(var(--anchor-width), 22rem)", maxWidth: "calc(100vw - 2rem)" }}
        >
          <SelectItem value={NONE}>{t("funnelMapNone")}</SelectItem>
          {paths.map((entry) => {
            const blocked = entry.type === "list" && !listOk
            return (
              <SelectItem key={entry.path} value={entry.path} disabled={blocked}>
                <span className="flex min-w-0 items-center gap-2">
                  <span className="truncate font-mono text-xs">{entry.path}</span>
                  <span className="truncate text-xs text-muted-foreground">
                    {entry.preview || t("funnelMapEmpty")}
                  </span>
                  {valueBadges(entry)}
                </span>
              </SelectItem>
            )
          })}
          <SelectItem value={MANUAL}>{t("funnelMapType")}</SelectItem>
        </SelectContent>
      </Select>
    )
  }

  function row(target: string, title: string, hint?: string, recommended?: boolean) {
    const current = draft[target] ?? ""
    const parts = combinedPathParts(current)
    const filled = parts.filter(Boolean)
    const combined = filled.length > 1
    const canAdd =
      canCombineFunnelSources(target) &&
      parts.length < MAX_COMBINED_PATHS &&
      parts[parts.length - 1] !== ""
    const value = filled.length > 0 && sample ? readMappedValue(sample, current) : undefined
    const missingPart = sample ? filled.some((path) => getByPath(sample, path) === undefined) : false
    // The sender's own key with the same name is read as it is, even when it is not mapped.
    const sameName = filled.length === 0 && sample ? pathByKey.get(target) : undefined
    return (
      <div
        key={target}
        className="grid gap-1.5 sm:grid-cols-[minmax(0,13rem)_minmax(0,1fr)] sm:items-start sm:gap-3"
      >
        <div className="min-w-0 pt-1.5">
          <p className="flex items-center gap-1.5 truncate font-mono text-[12px] text-foreground">
            {title}
            {recommended ? (
              <span className="rounded bg-primary/10 px-1 py-px font-sans text-[10px] font-medium text-primary">
                {t("webhookRecommended")}
              </span>
            ) : null}
          </p>
          {hint ? <p className="truncate text-[11px] text-muted-foreground">{hint}</p> : null}
        </div>
        <div className="min-w-0 space-y-1">
          {parts.map((part, index) => (
            <div key={index} className="flex min-w-0 items-center gap-1.5">
              {index > 0 ? (
                <span className="w-3 shrink-0 text-center text-xs font-semibold text-muted-foreground">
                  +
                </span>
              ) : null}
              <div className="min-w-0 flex-1">{sourceControl(target, index, part, title)}</div>
              {parts.length > 1 ? (
                <button
                  type="button"
                  className="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-red-50 hover:text-red-700"
                  aria-label={t("funnelMapRemovePart")}
                  onClick={() => removePart(target, index)}
                >
                  <XIcon className="size-3.5" aria-hidden />
                </button>
              ) : null}
            </div>
          ))}
          {canAdd ? (
            <button
              type="button"
              className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
              onClick={() => addPart(target)}
            >
              <PlusIcon className="size-3" aria-hidden />
              {t("funnelMapAddPart")}
            </button>
          ) : null}
          {combined ? (
            <p className="truncate text-[11px] text-muted-foreground">
              {sample && typeof value === "string" && value
                ? t("funnelMapCombinedPreview").replace("{value}", value)
                : t("funnelMapCombinedHint")}
            </p>
          ) : null}
          {sameName ? (
            <p className="truncate text-[11px] text-muted-foreground">
              {t("funnelMapSameName").replace("{path}", sameName.path)}
            </p>
          ) : null}
          {missingPart ? (
            <p className="text-[11px] text-amber-800">{t("funnelMapNotInSample")}</p>
          ) : null}
          {value !== null && typeof value === "object" && !Array.isArray(value) ? (
            <p className="text-[11px] text-amber-800">{t("funnelMapObjectValue")}</p>
          ) : null}
        </div>
      </div>
    )
  }

  const mappedCount = Object.keys(cleaned(draft)).length

  return (
    <div className="space-y-4 text-sm">
      {sample ? (
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className={adminOutlineButtonClass}
            onClick={autoMatch}
          >
            <SparklesIcon className="size-4" aria-hidden />
            {t("funnelMapAuto")}
          </Button>
        </div>
      ) : null}
      {truncated ? (
        <p className="text-xs text-muted-foreground">{t("funnelSampleTruncated")}</p>
      ) : null}

      <div className="space-y-2.5">
        <p className="text-xs font-medium text-muted-foreground">{t("webhookStandardFields")}</p>
        {STANDARD_WEBHOOK_FIELDS.filter(
          (field) => field.key !== "serviceIds" && allowedStandard.has(field.key)
        ).map((field) =>
          row(
            field.key,
            webhookStandardFieldMapLabel(field.key),
            undefined,
            RECOMMENDED.has(field.key)
          )
        )}
      </div>

      {allowedStandard.has("serviceIds") ? (
      <div className="space-y-2.5 rounded-xl border border-[#e8e0d8] bg-[#faf8f6] p-3.5">
        <p className="text-xs font-medium text-muted-foreground">{t("funnelOwnServicesSection")}</p>
        <p className="text-xs text-muted-foreground">
          {t(
            serviceIdsEditor === "text" ? "funnelMapServiceIdsHintTextMode" : "funnelMapServiceIdsHint"
          )}
        </p>
        {row("serviceIds", "serviceIds")}
        {serviceIdsEditor === "picker" ? (
          <>
            <WebhookServicesReference
              services={webhookServices}
              flat
              introKey="funnelMappingServicesIntro"
            />
            {enabledServices.length > 0 ? (
              <FunnelServiceValueMap
                slug={slug}
                sample={sample}
                serviceIdsPath={draft.serviceIds ?? ""}
                catalog={serviceCatalog}
                enabledServices={enabledServices}
              />
            ) : null}
          </>
        ) : null}
      </div>
      ) : null}

      {customFields.length > 0 ? (
        <div className="space-y-2.5">
          <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            {t("webhookSheetFields")}
          </p>
          {customFields.map((field) =>
            row(
              `${FUNNEL_TARGET_PREFIX}${field.key}`,
              `customFields.${field.key}`,
              `${field.label} · ${t(fieldTypeLabelKey(field.type))}`
            )
          )}
        </div>
      ) : null}

      {danglingKeys.length > 0 ||
      (serviceIdsEditor === "picker" && danglingServiceSlugs.length > 0) ? (
        <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3">
          <p className="flex items-center gap-2 text-sm font-semibold text-amber-950">
            <AlertTriangleIcon className="size-4 text-amber-700" aria-hidden />
            {t("funnelMappingRemovedHeading")}
          </p>
          <ul className="space-y-1.5">
            {danglingKeys.map((key) => {
              const target = `${FUNNEL_TARGET_PREFIX}${key}`
              return (
                <li key={target} className="flex items-center justify-between gap-3">
                  <span className="min-w-0 truncate font-mono text-xs text-amber-950">
                    {target} ← {draft[target]}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="shrink-0 border-amber-400 bg-white"
                    onClick={() => removeTarget(target)}
                  >
                    <Trash2Icon className="size-4" />
                    {t("funnelMappingRemove")}
                  </Button>
                </li>
              )
            })}
            {serviceIdsEditor === "picker"
              ? danglingServiceSlugs.map((slug) => {
                  const target = `${FUNNEL_SERVICE_TARGET_PREFIX}${slug}`
                  return (
                    <li key={target} className="flex items-center justify-between gap-3">
                      <span className="min-w-0 truncate font-mono text-xs text-amber-950">
                        {target} ← {draft[target]}
                      </span>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="shrink-0 border-amber-400 bg-white"
                        onClick={() => removeTarget(target)}
                      >
                        <Trash2Icon className="size-4" />
                        {t("funnelMappingRemove")}
                      </Button>
                    </li>
                  )
                })
              : null}
          </ul>
        </div>
      ) : null}

      {error ? (
        <p
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
        >
          {error}
        </p>
      ) : null}

      <div className="space-y-2 rounded-xl border border-[#efe7de] bg-[#faf8f6] p-3.5">
        <p className="font-medium text-foreground">{t("funnelPreviewTitle")}</p>
        <FunnelTestPanel
          slug={slug}
          funnelId={funnelId}
          payload={sample}
          mapping={cleaned(draft)}
          allowPaste
        />
      </div>

      <div className="sticky bottom-0 z-10 -mx-4 -mb-4 flex flex-wrap items-center gap-2 border-t border-[#efe7de] bg-white/95 px-4 py-3 backdrop-blur sm:-mx-5 sm:-mb-5 sm:px-5">
        <Button type="button" size="sm" disabled={!dirty || saving} onClick={() => void save()}>
          {saving ? <Loader2Icon className="size-4 animate-spin" /> : null}
          {t("funnelMappingSave")}
        </Button>
        {dirty ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={saving}
            onClick={() => setDraft({ ...savedMapping })}
          >
            {t("funnelMappingDiscard")}
          </Button>
        ) : null}
        <span role="status" className="ml-auto text-xs text-muted-foreground tabular-nums">
          {saved && !dirty
            ? t("funnelMappingSaved")
            : t("funnelStatusMapped")
                .replace("{mapped}", String(mappedCount))
                .replace("{total}", String(targets.length))}
        </span>
      </div>
    </div>
  )
}

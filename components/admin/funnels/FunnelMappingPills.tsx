"use client"

import { useState } from "react"
import { PlusIcon, XIcon } from "lucide-react"

import { useLanguage } from "@/components/i18n/LanguageProvider"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import type { PayloadPath } from "@/lib/leads/payload-paths"
import { getByPath, splitCombinedPaths } from "@/lib/leads/source-path"
import { cn } from "cn"

const PICK_NONE = "__pick_none__"
const PICK_MANUAL = "__pick_manual__"

type Props = {
  title: string
  /** Paths already mapped to this field, in order. */
  paths: readonly string[]
  sample: Record<string, unknown> | null
  options: readonly PayloadPath[]
  /** List values are only allowed on the services field. */
  allowList: boolean
  /** How many paths this field takes (1 for service fields). */
  max: number
  placeholder: string
  onChange: (paths: string[]) => void
}

/** A mapped field shown as one box of path pills, with an add control at the end. */
export function FunnelMappingPills({
  title,
  paths,
  sample,
  options,
  allowList,
  max,
  placeholder,
  onChange,
}: Props) {
  const { t } = useLanguage()
  const [typingWanted, setTypingWanted] = useState(false)
  const [text, setText] = useState("")

  const typing = !sample || typingWanted
  const canAdd = paths.length < max
  const available = options.filter((entry) => !paths.includes(entry.path))
  const pathInfo = new Map(options.map((entry) => [entry.path, entry]))

  function add(next: readonly string[]) {
    const fresh = next.filter((path) => !paths.includes(path))
    if (fresh.length === 0) return
    onChange([...paths, ...fresh].slice(0, max))
  }

  function remove(index: number) {
    onChange(paths.filter((_, i) => i !== index))
  }

  function commitText() {
    const typed = splitCombinedPaths(text)
    setText("")
    if (typed.length > 0) add(typed)
    if (sample) setTypingWanted(false)
  }

  return (
    <div
      role="group"
      aria-label={title}
      className="flex min-h-9 w-full min-w-0 flex-wrap items-center gap-1 rounded-lg border border-[#d3c3b2] bg-white px-1.5 py-1 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15"
    >
      {paths.map((path, index) => {
        const info = pathInfo.get(path)
        const missing = sample ? getByPath(sample, path) === undefined : false
        return (
          <span key={`${path}-${index}`} className="contents">
            {index > 0 ? (
              <span className="text-[11px] font-semibold text-muted-foreground" aria-hidden>
                +
              </span>
            ) : null}
            <span
              className={cn(
                "inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-full border py-0.5 pr-0.5 pl-2.5 text-xs",
                missing
                  ? "border-amber-300 bg-amber-50 text-amber-950"
                  : "border-[#e2d6c8] bg-[#faf6f1] text-foreground"
              )}
              title={missing ? t("funnelMapNotInSample") : path}
            >
              <span className="truncate font-mono font-medium">{path}</span>
              {info ? (
                <span className="max-w-[9rem] truncate text-muted-foreground">
                  {info.preview || t("funnelMapEmpty")}
                </span>
              ) : null}
              <button
                type="button"
                className="flex size-5 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-red-50 hover:text-red-700"
                aria-label={`${t("funnelMapRemovePart")}: ${path}`}
                onClick={() => remove(index)}
              >
                <XIcon className="size-3" aria-hidden />
              </button>
            </span>
          </span>
        )
      })}

      {canAdd && typing ? (
        <input
          className="h-7 min-w-[8rem] flex-1 bg-transparent px-1 font-mono text-xs outline-none placeholder:font-sans placeholder:text-muted-foreground/70"
          value={text}
          autoFocus={typingWanted}
          placeholder={paths.length === 0 ? placeholder : t("funnelMapAddPart")}
          spellCheck={false}
          autoComplete="off"
          aria-label={`${title}: ${t("funnelMapPathLabel")}`}
          onChange={(e) => setText(e.target.value)}
          onBlur={commitText}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault()
              commitText()
            } else if (e.key === "Escape" && sample) {
              setText("")
              setTypingWanted(false)
            } else if (e.key === "Backspace" && text === "" && paths.length > 0) {
              remove(paths.length - 1)
            }
          }}
        />
      ) : null}

      {canAdd && !typing ? (
        <Select
          value={PICK_NONE}
          onValueChange={(value) => {
            if (value === PICK_MANUAL) {
              setTypingWanted(true)
              return
            }
            if (typeof value === "string" && value !== PICK_NONE) add([value])
          }}
        >
          <SelectTrigger
            aria-label={paths.length === 0 ? `${title}: ${t("funnelMapPick")}` : t("funnelMapAddPart")}
            className={cn(
              "min-w-0 text-xs",
              paths.length === 0
                ? "h-7 flex-1 justify-between border-0 bg-transparent px-1 text-muted-foreground"
                : "h-6 gap-1 rounded-full border-dashed border-[#d3c3b2] bg-transparent px-2 text-primary hover:border-primary/60 [&>svg]:hidden"
            )}
          >
            <SelectValue>
              {paths.length === 0 ? (
                <span className="truncate">{t("funnelMapPick")}</span>
              ) : (
                <span className="flex items-center gap-1 font-medium">
                  <PlusIcon className="size-3" aria-hidden />
                  {t("funnelMapAddPart")}
                </span>
              )}
            </SelectValue>
          </SelectTrigger>
          <SelectContent
            alignItemWithTrigger={false}
            align="start"
            className="max-h-80"
            style={{ minWidth: "max(var(--anchor-width), 22rem)", maxWidth: "calc(100vw - 2rem)" }}
          >
            {available.map((entry) => (
              <SelectItem
                key={entry.path}
                value={entry.path}
                disabled={entry.type === "list" && !allowList}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span className="truncate font-mono text-xs">{entry.path}</span>
                  <span className="truncate text-xs text-muted-foreground">
                    {entry.preview || t("funnelMapEmpty")}
                  </span>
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
                </span>
              </SelectItem>
            ))}
            <SelectItem value={PICK_MANUAL}>{t("funnelMapType")}</SelectItem>
          </SelectContent>
        </Select>
      ) : null}
    </div>
  )
}

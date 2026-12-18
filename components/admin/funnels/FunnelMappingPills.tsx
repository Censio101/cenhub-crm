"use client"

import { useId, useState } from "react"
import { XIcon } from "lucide-react"

import { useLanguage } from "@/components/i18n/LanguageProvider"
import type { PayloadPath } from "@/lib/leads/payload-paths"
import { getByPath, splitCombinedPaths } from "@/lib/leads/source-path"
import { cn } from "cn"

const MAX_SUGGESTIONS = 60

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
  /** Example path for this field, shown in the placeholder. */
  placeholder: string
  onChange: (paths: string[]) => void
}

/**
 * A mapped field shown as one box of path pills. The text box at the end takes a typed
 * field name (Enter adds it, even when the sample does not have it) and suggests fields
 * from the captured sample.
 */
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
  const listId = useId()
  const [text, setText] = useState("")
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)

  const canAdd = paths.length < max
  const pathInfo = new Map(options.map((entry) => [entry.path, entry]))
  const query = text.trim().toLowerCase()
  const suggestions = sample
    ? options
        .filter((entry) => !paths.includes(entry.path))
        .filter(
          (entry) =>
            !query ||
            entry.path.toLowerCase().includes(query) ||
            entry.preview.toLowerCase().includes(query)
        )
        .slice(0, MAX_SUGGESTIONS)
    : []
  const listOpen = open && canAdd && suggestions.length > 0

  function blocked(entry: PayloadPath) {
    return entry.type === "list" && !allowList
  }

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
    setActive(-1)
    if (typed.length > 0) add(typed)
  }

  function pick(entry: PayloadPath) {
    if (blocked(entry)) return
    setText("")
    setActive(-1)
    add([entry.path])
  }

  function move(step: number) {
    if (suggestions.length === 0) return
    setOpen(true)
    setActive((current) => {
      let next = current
      for (let i = 0; i < suggestions.length; i += 1) {
        next = (next + step + suggestions.length) % suggestions.length
        if (!blocked(suggestions[next])) return next
      }
      return -1
    })
  }

  const emptyPlaceholder = sample
    ? t("funnelMapTypeOrPick")
    : t("funnelMapTypeName").replace("{example}", placeholder)

  return (
    <div className="relative min-w-0">
      <div
        role="group"
        aria-label={title}
        className="flex min-h-9 w-full min-w-0 flex-wrap items-center gap-1 rounded-lg border border-[#d3c3b2] bg-white px-1.5 py-1 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15"
      >
        {paths.map((path, index) => {
          const info = pathInfo.get(path)
          const fresh = sample ? getByPath(sample, path) === undefined : false
          return (
            <span key={`${path}-${index}`} className="contents">
              {index > 0 ? (
                <span className="text-[11px] font-semibold text-muted-foreground" aria-hidden>
                  +
                </span>
              ) : null}
              <span
                className={cn(
                  "inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-full border py-0.5 pr-0.5 pl-2.5 text-xs text-foreground",
                  fresh ? "border-dashed border-[#c9b8a5] bg-white" : "border-[#e2d6c8] bg-[#faf6f1]"
                )}
                title={fresh ? t("funnelMapNotInSample") : path}
              >
                <span className="truncate font-mono font-medium">{path}</span>
                {fresh ? (
                  <span className="rounded bg-[#f3ebe3] px-1 py-px text-[10px] font-medium text-muted-foreground">
                    {t("funnelMapNewTag")}
                  </span>
                ) : info ? (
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

        {canAdd ? (
          <input
            role="combobox"
            aria-expanded={listOpen}
            aria-controls={listOpen ? listId : undefined}
            aria-autocomplete="list"
            aria-activedescendant={listOpen && active >= 0 ? `${listId}-${active}` : undefined}
            aria-label={`${title}: ${t("funnelMapPathLabel")}`}
            className="h-7 min-w-[9rem] flex-1 bg-transparent px-1 font-mono text-xs outline-none placeholder:font-sans placeholder:text-muted-foreground/70"
            value={text}
            placeholder={paths.length === 0 ? emptyPlaceholder : t("funnelMapAddPart")}
            spellCheck={false}
            autoComplete="off"
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              setText(e.target.value)
              setOpen(true)
              setActive(-1)
            }}
            onBlur={() => {
              commitText()
              setOpen(false)
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault()
                move(1)
              } else if (e.key === "ArrowUp") {
                e.preventDefault()
                move(-1)
              } else if (e.key === "Enter") {
                e.preventDefault()
                const chosen = listOpen && active >= 0 ? suggestions[active] : undefined
                if (chosen) pick(chosen)
                else commitText()
              } else if (e.key === "Escape") {
                setOpen(false)
                setActive(-1)
              } else if (e.key === "Backspace" && text === "" && paths.length > 0) {
                remove(paths.length - 1)
              }
            }}
          />
        ) : null}
      </div>

      {listOpen ? (
        <ul
          id={listId}
          role="listbox"
          aria-label={t("funnelMapSampleFields")}
          className="absolute top-full left-0 z-30 mt-1 max-h-64 w-full min-w-[18rem] overflow-y-auto rounded-lg bg-popover p-1 text-popover-foreground shadow-md ring-1 ring-foreground/10"
        >
          {suggestions.map((entry, index) => {
            const disabled = blocked(entry)
            return (
              <li
                key={entry.path}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={index === active}
                aria-disabled={disabled}
                className={cn(
                  "flex min-w-0 cursor-default items-center gap-2 rounded-md px-1.5 py-1 text-xs",
                  index === active && "bg-accent text-accent-foreground",
                  disabled ? "opacity-50" : "hover:bg-accent"
                )}
                onMouseDown={(e) => {
                  // Keep focus in the input so blur does not add the half-typed text first.
                  e.preventDefault()
                  pick(entry)
                }}
                onMouseEnter={() => {
                  if (!disabled) setActive(index)
                }}
              >
                <span className="truncate font-mono">{entry.path}</span>
                <span className="truncate text-muted-foreground">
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
              </li>
            )
          })}
        </ul>
      ) : null}
    </div>
  )
}

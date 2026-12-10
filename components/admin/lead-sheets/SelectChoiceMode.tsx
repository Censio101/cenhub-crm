"use client"

import { useLanguage } from "@/components/i18n/LanguageProvider"
import { cn } from "cn"

/** One choice or several, for a select field. */
export function SelectChoiceMode({
  multiple,
  onChange,
  disabled,
}: {
  multiple: boolean
  onChange: (multiple: boolean) => void
  disabled?: boolean
}) {
  const { t } = useLanguage()
  const choices = [
    { many: false, label: t("leadSheetsSelectOne") },
    { many: true, label: t("leadSheetsSelectMany") },
  ] as const

  return (
    <fieldset className="grid gap-1.5" disabled={disabled}>
      <legend className="text-sm font-medium">{t("leadSheetsSelectMode")}</legend>
      <div role="radiogroup" className="grid grid-cols-2 gap-2">
        {choices.map((choice) => {
          const selected = multiple === choice.many
          return (
            <button
              key={choice.label}
              type="button"
              role="radio"
              aria-checked={selected}
              className={cn(
                "rounded-xl border px-3 py-2 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30",
                selected
                  ? "border-primary bg-primary/5 font-medium text-primary"
                  : "border-[#d3c3b2] bg-white hover:border-primary/45"
              )}
              onClick={() => onChange(choice.many)}
            >
              {choice.label}
            </button>
          )
        })}
      </div>
    </fieldset>
  )
}

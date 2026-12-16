import { da } from "@/lib/i18n/locales/da"
import { en } from "@/lib/i18n/locales/en"
import { builtinColumnLabelKey } from "@/lib/lead-sheet/lead-labels"
import { BUILTIN_COLUMN_KEYS, type BuiltinColumnKey } from "@/lib/lead-sheet/types"

/** Extra names people use for the standard Service and Privat/Erhverv columns. */
const SYNONYMS: Partial<Record<BuiltinColumnKey, readonly string[]>> = {
  serviceIds: ["service", "services", "ydelse", "ydelser", "serviceydelse", "serviceydelser"],
  segment: [
    "segment",
    "erhverv",
    "privat",
    "privaterhverv",
    "erhvervprivat",
    "privatellererhverv",
    "erhvervellerprivat",
    "kundetype",
    "businesstype",
    "consumerbusiness",
    "b2bb2c",
    "b2cb2b",
  ],
}

const TRANSLITERATION: Record<string, string> = { æ: "ae", ø: "oe", å: "aa" }

/** Lowercase, accents and æøå folded, and everything but letters and digits dropped. */
export function normalizeFieldName(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[æøå]/g, (ch) => TRANSLITERATION[ch] ?? ch)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "")
}

const NAME_TO_KEY = new Map<string, BuiltinColumnKey>()
for (const key of BUILTIN_COLUMN_KEYS) {
  const labelKey = builtinColumnLabelKey(key)
  for (const name of [da[labelKey], en[labelKey], ...(SYNONYMS[key] ?? [])]) {
    const normalized = normalizeFieldName(name)
    if (normalized && !NAME_TO_KEY.has(normalized)) NAME_TO_KEY.set(normalized, key)
  }
}

/** The standard column a custom field name would duplicate, or `null`. */
export function standardFieldForName(name: string): BuiltinColumnKey | null {
  const normalized = normalizeFieldName(name)
  if (!normalized) return null
  return NAME_TO_KEY.get(normalized) ?? null
}

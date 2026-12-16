/**
 * Source paths point at a value inside a sender's JSON: `contact.name`, `answers.0.value`,
 * `Your Name`. Safe for browser and server (no Node imports).
 */

/** Keys that must never be read through a path (they reach into object internals). */
const UNSAFE_PATH_KEYS = new Set(["__proto__", "constructor", "prototype"])

/**
 * Splits a source path on dots. A key that itself contains a dot is written with a backslash
 * (`contact\.email`); `\\` is a literal backslash. Spaces inside a segment are fine.
 */
export function splitSourcePath(path: string): string[] {
  const parts: string[] = []
  let current = ""
  for (let i = 0; i < path.length; i += 1) {
    const ch = path[i]
    if (ch === "\\" && (path[i + 1] === "." || path[i + 1] === "\\")) {
      current += path[i + 1]
      i += 1
    } else if (ch === ".") {
      parts.push(current)
      current = ""
    } else {
      current += ch
    }
  }
  parts.push(current)
  return parts
}

/** Writes one key as a path segment (the reverse of `splitSourcePath`). */
export function escapePathSegment(segment: string): string {
  return segment.replace(/\\/g, "\\\\").replace(/\./g, "\\.")
}

/**
 * One mapping source may combine several paths (`first_name + last_name`). The values are
 * joined with a space. A key that itself contains " + " cannot be combined.
 */
export const COMBINED_PATH_SEPARATOR = " + "

export const MAX_COMBINED_PATHS = 4

/** The paths in a mapping source, empty ones included (the editor shows them as blank rows). */
export function combinedPathParts(source: string): string[] {
  return source.split(COMBINED_PATH_SEPARATOR).map((part) => part.trim())
}

/** The non-empty paths in a mapping source. */
export function splitCombinedPaths(source: string): string[] {
  return combinedPathParts(source).filter(Boolean)
}

export function joinCombinedPaths(paths: readonly string[]): string {
  return paths.join(COMBINED_PATH_SEPARATOR)
}

function combinablePart(value: unknown): string {
  if (typeof value === "string") return value.trim()
  if (typeof value === "number" || typeof value === "boolean") return String(value)
  return ""
}

/**
 * The value a mapping source reads. One path returns the raw value (lists and objects too).
 * Several paths return their text values joined with a space, or undefined when none is there.
 */
export function readMappedValue(obj: unknown, source: string): unknown {
  const paths = splitCombinedPaths(source)
  if (paths.length === 0) return undefined
  if (paths.length === 1) return getByPath(obj, paths[0])
  const values = paths.map((path) => getByPath(obj, path))
  if (values.every((value) => value === undefined)) return undefined
  return values.map(combinablePart).filter(Boolean).join(" ")
}

export function getByPath(obj: unknown, path: string): unknown {
  if (!path) return undefined
  let current: unknown = obj
  for (const part of splitSourcePath(path)) {
    if (current == null || typeof current !== "object") return undefined
    if (UNSAFE_PATH_KEYS.has(part)) return undefined
    if (!Object.prototype.hasOwnProperty.call(current, part)) return undefined
    current = (current as Record<string, unknown>)[part]
  }
  return current
}

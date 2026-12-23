import { isClosedStatus } from "@/lib/follow-up/rules"
import type { LeadStatusId } from "@/lib/leads"

export type StatusStep = {
  status: LeadStatusId
  at: string
  /** Tracking started here; the lead is older, so its real start is unknown. */
  baseline: boolean
}

export type StatusHistoryItem = StatusStep & {
  /** Null for a closed status, which has no timer. */
  durationMs: number | null
  current: boolean
}

export type StatusHistory = {
  /** Oldest first. */
  items: StatusHistoryItem[]
  total:
    | { kind: "sinceCameIn" | "sinceTracking" | "closedAfter"; ms: number }
    /** Closed, but nobody knows when the lead came in. */
    | null
}

/** Steps must be oldest first. */
export function describeStatusHistory(steps: readonly StatusStep[], now: number): StatusHistory {
  const items = steps.map((step, index): StatusHistoryItem => {
    const next = steps[index + 1]
    const start = Date.parse(step.at)
    const current = !next
    const durationMs = next
      ? Date.parse(next.at) - start
      : isClosedStatus(step.status)
        ? null
        : now - start
    return { ...step, current, durationMs: durationMs === null ? null : Math.max(0, durationMs) }
  })

  const first = steps[0]
  const last = steps[steps.length - 1]
  if (!first || !last) return { items, total: null }

  const start = Date.parse(first.at)
  if (isClosedStatus(last.status)) {
    return {
      items,
      total:
        first.baseline || steps.length === 1
          ? null
          : { kind: "closedAfter", ms: Math.max(0, Date.parse(last.at) - start) },
    }
  }
  return {
    items,
    total: { kind: first.baseline ? "sinceTracking" : "sinceCameIn", ms: Math.max(0, now - start) },
  }
}

import { describe, expect, it } from "vitest"

import { describeStatusHistory, type StatusStep } from "@/lib/follow-up/history"
import { HOUR_MS } from "@/lib/follow-up/rules"

const START = Date.parse("2026-12-01T10:00:00Z")
const step = (status: StatusStep["status"], hours: number, baseline = false): StatusStep => ({
  status,
  at: new Date(START + hours * HOUR_MS).toISOString(),
  baseline,
})

describe("describeStatusHistory", () => {
  it("gives each step its length and counts the current one until now", () => {
    const history = describeStatusHistory(
      [step("new_waiting_call", 0), step("call_1", 5)],
      START + 12 * HOUR_MS
    )
    expect(history.items.map((item) => item.durationMs)).toEqual([5 * HOUR_MS, 7 * HOUR_MS])
    expect(history.items.map((item) => item.current)).toEqual([false, true])
    expect(history.total).toEqual({ kind: "sinceCameIn", ms: 12 * HOUR_MS })
  })

  it("stops at the moment a lead was closed", () => {
    const history = describeStatusHistory(
      [step("new_waiting_call", 0), step("won", 30)],
      START + 900 * HOUR_MS
    )
    expect(history.items[1]!.durationMs).toBeNull()
    expect(history.total).toEqual({ kind: "closedAfter", ms: 30 * HOUR_MS })
  })

  it("does not claim to know when an older lead came in", () => {
    const open = describeStatusHistory([step("call_1", 0, true)], START + HOUR_MS)
    expect(open.total?.kind).toBe("sinceTracking")
    const closed = describeStatusHistory([step("call_1", 0, true), step("lost", 3)], START + HOUR_MS)
    expect(closed.total).toBeNull()
    expect(describeStatusHistory([], START)).toEqual({ items: [], total: null })
  })
})

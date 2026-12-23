import { describe, expect, it } from "vitest"

import {
  compareMostOverdueFirst,
  DEFAULT_LIMITS,
  formatDuration,
  HOUR_MS,
  isOverdue,
  limitHours,
  timeInStatusMs,
  type FollowUpClock,
  type TimedLead,
} from "@/lib/follow-up/rules"
import { LEAD_STATUSES } from "@/lib/leads"

const START = Date.parse("2026-12-01T10:00:00Z")
const clock: FollowUpClock = { limits: DEFAULT_LIMITS, countingFrom: null }
const lead = (status: TimedLead["status"], hoursAfterStart = 0): TimedLead => ({
  status,
  statusChangedAt: new Date(START + hoursAfterStart * HOUR_MS).toISOString(),
})

describe("overdue", () => {
  it("is not overdue at exactly the limit, and is just after it", () => {
    expect(isOverdue(lead("new_waiting_call"), clock, START + 24 * HOUR_MS)).toBe(false)
    expect(isOverdue(lead("new_waiting_call"), clock, START + 24 * HOUR_MS + 1)).toBe(true)
  })

  it("has a limit for every open status and none for closed ones", () => {
    const closed = LEAD_STATUSES.filter((s) => limitHours(s.id, DEFAULT_LIMITS) === null).map((s) => s.id)
    expect(closed).toEqual(["not_qualified", "lost", "won"])
    expect(limitHours("call_5", DEFAULT_LIMITS)).toBe(48)
    for (const id of closed) {
      expect(isOverdue(lead(id), clock, START + 9999 * HOUR_MS)).toBe(false)
      expect(timeInStatusMs(lead(id), clock, START + HOUR_MS)).toBeNull()
    }
  })

  it("is never overdue without a limit", () => {
    const never = { ...clock, limits: { ...DEFAULT_LIMITS, calls: null } }
    expect(isOverdue(lead("call_1"), never, START + 9999 * HOUR_MS)).toBe(false)
  })

  it("counts old leads from the day it was switched on", () => {
    const on = new Date(START + 500 * HOUR_MS).toISOString()
    const later = { ...clock, countingFrom: on }
    expect(isOverdue(lead("new_waiting_call"), later, START + 510 * HOUR_MS)).toBe(false)
    expect(timeInStatusMs(lead("new_waiting_call"), later, START + 510 * HOUR_MS)).toBe(10 * HOUR_MS)
    // A status changed after that counts from its own change.
    expect(timeInStatusMs(lead("call_1", 505), later, START + 510 * HOUR_MS)).toBe(5 * HOUR_MS)
  })

  it("shows no time for a lead without a saved time", () => {
    expect(timeInStatusMs({ status: "call_1" }, clock, START)).toBeNull()
    expect(isOverdue({ status: "call_1" }, clock, START)).toBe(false)
  })
})

describe("compareMostOverdueFirst", () => {
  it("sorts by time over the limit, not by time in status, with closed leads last", () => {
    const clockWithNever = { ...clock, limits: { ...DEFAULT_LIMITS, proposal_sent: null } }
    const won = lead("won")
    const never = lead("proposal_sent")
    const waiting = lead("waiting_on_client") // 168h limit
    const fresh = lead("new_waiting_call", 100) // later start, but over its 24h limit sooner
    const call = lead("call_1", 10)
    const sorted = [won, never, waiting, fresh, call].sort((a, b) =>
      compareMostOverdueFirst(a, b, clockWithNever)
    )
    expect(sorted).toEqual([call, fresh, waiting, never, won])
  })
})

describe("formatDuration", () => {
  const cases: [number, string, string][] = [
    [0, "0m", "0m"],
    [59.9 / 60, "59m", "59m"],
    [1, "1h", "1h"],
    [47.99, "47h", "47h"],
    [48, "2d", "2d"],
    [124.9, "5d", "5d\u00a04h"],
  ]
  it.each(cases)("%f hours", (hours, short, long) => {
    expect(formatDuration(hours * HOUR_MS, "en", "short")).toBe(short)
    expect(formatDuration(hours * HOUR_MS, "en", "long")).toBe(long)
  })

  it("writes Danish units", () => {
    expect(formatDuration(35 * 60_000, "da")).toBe("35\u00a0min")
    expect(formatDuration(32 * HOUR_MS, "da")).toBe("32\u00a0t")
    expect(formatDuration(124 * HOUR_MS, "da")).toBe("5\u00a0d\u00a04\u00a0t")
    expect(formatDuration(124 * HOUR_MS, "da", "short")).toBe("5\u00a0d")
  })
})

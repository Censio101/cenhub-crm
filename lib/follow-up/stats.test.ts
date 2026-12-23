import { describe, expect, it } from "vitest"

import { compareFirstCalls, type FollowUpStats } from "@/lib/follow-up/stats"

const stats = (won: number, lost: number, wonSeconds = 100, lostSeconds = 200): FollowUpStats => ({
  statusSeconds: {},
  stepAverageSeconds: null,
  firstCallMedianSeconds: null,
  wonAverageSeconds: null,
  wonFirstCall: { leads: won, seconds: won ? wonSeconds : null },
  lostFirstCall: { leads: lost, seconds: lost ? lostSeconds : null },
})

describe("compareFirstCalls", () => {
  it("is hidden with 9 won leads and shown with 10 won and 10 lost", () => {
    expect(compareFirstCalls(stats(9, 50))).toBeNull()
    expect(compareFirstCalls(stats(50, 9))).toBeNull()
    expect(compareFirstCalls(stats(10, 10))).toEqual({ won: 100, lost: 200, wonSooner: true })
  })

  it("only says won leads were called sooner when that is true", () => {
    expect(compareFirstCalls(stats(10, 10, 300, 200))?.wonSooner).toBe(false)
    expect(compareFirstCalls(stats(10, 10, 200, 200))?.wonSooner).toBe(false)
  })
})

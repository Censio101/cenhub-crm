import { describe, expect, it } from "vitest"

import {
  businessMorning,
  copenhagenAt,
  copenhagenParts,
  inviteExpiryPhrase,
  isDanishWeekdaySendSlot,
} from "@/lib/auth/danish-business-time"

describe("businessMorning", () => {
  it("skips Saturday and Sunday when counting from Friday", () => {
    const fridayAfternoon = copenhagenAt(2026, 6, 5, 15)
    expect(copenhagenParts(fridayAfternoon).weekday).toBe(5)

    const one = copenhagenParts(businessMorning(fridayAfternoon, 1))
    expect(one).toMatchObject({ year: 2026, month: 6, day: 8, hour: 8, weekday: 1 })

    const two = copenhagenParts(businessMorning(fridayAfternoon, 2))
    expect(two).toMatchObject({ year: 2026, month: 6, day: 9, hour: 8, weekday: 2 })
  })

  it("starts a Saturday or Sunday issue from Monday", () => {
    const saturday = copenhagenAt(2026, 6, 6, 11)
    const sunday = copenhagenAt(2026, 6, 7, 11)
    expect(copenhagenParts(saturday).weekday).toBe(6)
    expect(copenhagenParts(sunday).weekday).toBe(7)

    expect(copenhagenParts(businessMorning(saturday, 1))).toMatchObject({
      year: 2026,
      month: 6,
      day: 9,
      hour: 8,
      weekday: 2,
    })
    expect(copenhagenParts(businessMorning(sunday, 1))).toMatchObject({
      year: 2026,
      month: 6,
      day: 9,
      hour: 8,
      weekday: 2,
    })
  })

  it("uses Danish winter and summer time for 08:00", () => {
    expect(copenhagenAt(2026, 1, 12, 8).toISOString()).toBe("2026-01-12T07:00:00.000Z")
    expect(copenhagenAt(2026, 6, 8, 8).toISOString()).toBe("2026-06-08T06:00:00.000Z")
  })
})

describe("isDanishWeekdaySendSlot", () => {
  it("is only the 08:00 hour on a weekday", () => {
    expect(isDanishWeekdaySendSlot(copenhagenAt(2026, 6, 8, 8))).toBe(true)
    expect(isDanishWeekdaySendSlot(copenhagenAt(2026, 6, 8, 9))).toBe(false)
    expect(isDanishWeekdaySendSlot(copenhagenAt(2026, 6, 6, 8))).toBe(false)
  })
})

describe("inviteExpiryPhrase", () => {
  it("says 24 hours when the link ends the next morning", () => {
    const mondayMorning = copenhagenAt(2026, 6, 8, 8)
    const tuesdayMorning = copenhagenAt(2026, 6, 9, 8)
    expect(inviteExpiryPhrase(mondayMorning, tuesdayMorning)).toBe("om 24 timer")
  })

  it("names Monday when a weekend sits between the reminder and the expiry", () => {
    const fridayMorning = copenhagenAt(2026, 6, 5, 8)
    const mondayMorning = copenhagenAt(2026, 6, 8, 8)
    expect(inviteExpiryPhrase(fridayMorning, mondayMorning)).toBe("på mandag")
  })
})
import { describe, expect, it } from "vitest"

import { danishWorkday, isDanishHoliday } from "@/lib/follow-up/danish-workdays"

describe("isDanishHoliday", () => {
  it.each([
    [2027, 1, 1],
    [2027, 3, 25], // Maundy Thursday
    [2027, 3, 26], // Good Friday
    [2027, 3, 29], // Easter Monday
    [2027, 5, 6], // Ascension Day
    [2027, 5, 17], // Whit Monday
    [2026, 4, 6], // Easter Monday
    [2026, 12, 24],
    [2026, 12, 25],
  ])("%i-%i-%i is a holiday", (year, month, day) => {
    expect(isDanishHoliday(year, month, day)).toBe(true)
  })

  it("does not count Great Prayer Day, abolished in 2024, or ordinary days", () => {
    expect(isDanishHoliday(2027, 4, 23)).toBe(false)
    expect(isDanishHoliday(2026, 12, 23)).toBe(false)
  })
})

describe("danishWorkday", () => {
  it("uses Danish time in winter and summer", () => {
    expect(danishWorkday(new Date("2026-12-23T07:00:00Z"))).toEqual({ date: "2026-12-23", hour: 8, isWorkday: true })
    expect(danishWorkday(new Date("2026-07-01T06:00:00Z"))).toEqual({ date: "2026-07-01", hour: 8, isWorkday: true })
  })

  it("uses the Danish day around midnight", () => {
    // Sunday evening in UTC is already Monday in Denmark.
    expect(danishWorkday(new Date("2026-12-20T23:30:00Z"))).toEqual({ date: "2026-12-21", hour: 0, isWorkday: true })
    expect(danishWorkday(new Date("2026-12-19T12:00:00Z")).isWorkday).toBe(false)
  })
})

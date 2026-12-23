import { describe, expect, it } from "vitest"

import {
  formatLeadDateTime,
  nowLeadDateTime,
  parseInboundLeadDateTime,
  parseLeadDateTime,
} from "@/lib/leads/lead-datetime"

describe("parseLeadDateTime", () => {
  it.each([
    ["2026-03-24", { date: "2026-03-24", time: null }],
    ["2026-03-24 14:30", { date: "2026-03-24", time: "14:30" }],
    ["2026-03-24T09:05:00Z", { date: "2026-03-24", time: "09:05" }],
    ["24-03-2026", { date: "2026-03-24", time: null }],
    ["24.03.2026 14:30", { date: "2026-03-24", time: "14:30" }],
    ["4/3/2026 8:15", { date: "2026-03-04", time: "08:15" }],
  ])("reads %s", (input, expected) => {
    expect(parseLeadDateTime(input)).toEqual(expected)
  })

  it("ignores an impossible time but keeps the day", () => {
    expect(parseLeadDateTime("2026-03-24 25:99")).toEqual({ date: "2026-03-24", time: null })
  })

  it.each(["", "someday", "31-02-2026", null, undefined])("rejects %s", (input) => {
    expect(parseLeadDateTime(input)).toBeNull()
  })
})

describe("parseLeadDateTime with a separate time", () => {
  it("reads a day and a time that were joined from two fields", () => {
    expect(parseLeadDateTime("16-12-2026 14:30")).toEqual({ date: "2026-12-16", time: "14:30" })
    expect(parseLeadDateTime("16.12.2026 14.30")).toEqual({ date: "2026-12-16", time: "14:30" })
    expect(parseLeadDateTime("2026-12-16 2:30 PM")).toEqual({ date: "2026-12-16", time: "14:30" })
    expect(parseLeadDateTime("2026-12-16 12:05 am")).toEqual({ date: "2026-12-16", time: "00:05" })
  })

  it("prefers the separate time over midnight inside an ISO day", () => {
    expect(parseLeadDateTime("2026-12-16T00:00:00Z 14:30")).toEqual({
      date: "2026-12-16",
      time: "14:30",
    })
  })
})

describe("nowLeadDateTime", () => {
  it("uses the Copenhagen day and time", () => {
    // 22:30 UTC in summer is already the next day, 00:30, in Copenhagen.
    expect(nowLeadDateTime(new Date("2026-07-01T22:30:00Z"))).toEqual({
      date: "2026-07-02",
      time: "00:30",
    })
  })
})

describe("formatLeadDateTime", () => {
  it("writes the day first, then the time", () => {
    expect(formatLeadDateTime("2026-03-24", "14:30")).toBe("2026-03-24 14:30")
    expect(formatLeadDateTime("2026-03-24")).toBe("2026-03-24")
  })
})

describe("parseInboundLeadDateTime", () => {
  const now = new Date("2026-12-23T13:00:30Z")

  it("turns a timestamp with a time zone into Danish time", () => {
    expect(parseInboundLeadDateTime("2026-12-23T13:00:00Z", now)).toEqual({ date: "2026-12-23", time: "14:00" })
    expect(parseInboundLeadDateTime("2026-12-23T14:00:00.000+01:00", now)).toEqual({ date: "2026-12-23", time: "14:00" })
    // Summer time, and past midnight in Denmark.
    expect(parseInboundLeadDateTime("2026-07-01T22:30:00Z", now)).toEqual({ date: "2026-07-02", time: "00:30" })
  })

  it("keeps Danish time that a sender wrongly labels as UTC", () => {
    expect(parseInboundLeadDateTime("2026-12-23T14:00:00Z", now)).toEqual({ date: "2026-12-23", time: "14:00" })
  })

  it("reads everything else as written", () => {
    expect(parseInboundLeadDateTime("2026-12-23 13:00", now)).toEqual({ date: "2026-12-23", time: "13:00" })
    expect(parseInboundLeadDateTime("2026-12-16T00:00:00Z", now)).toEqual({ date: "2026-12-16", time: "00:00" })
    expect(parseInboundLeadDateTime("2026-12-16T00:00:00Z 14:30", now)).toEqual({ date: "2026-12-16", time: "14:30" })
    expect(parseInboundLeadDateTime("not a date", now)).toBeNull()
  })
})

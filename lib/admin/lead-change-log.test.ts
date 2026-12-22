import { describe, expect, it } from "vitest"

import {
  leadChangeSearchPattern,
  leadChangeWindow,
  parseLeadChangeLogQuery,
} from "@/lib/admin/lead-change-log"

describe("parseLeadChangeLogQuery", () => {
  it("defaults to the last 30 days, page 1, older edits hidden", () => {
    expect(parseLeadChangeLogQuery(new URLSearchParams())).toEqual({
      range: "30d",
      from: null,
      to: null,
      action: null,
      person: null,
      q: "",
      page: 1,
      includeOlder: false,
    })
  })

  it("accepts known actions, a user id or 'none', and ignores anything else", () => {
    const id = "0b9f3c2e-6a41-4d7e-9a55-1c2d3e4f5a6b"
    const parsed = parseLeadChangeLogQuery(
      new URLSearchParams({ action: "updated", person: id, older: "1", page: "3", q: " Jens " })
    )
    expect(parsed).toMatchObject({ action: "updated", person: id, includeOlder: true, page: 3, q: "Jens" })
    expect(parseLeadChangeLogQuery(new URLSearchParams({ person: "none" })).person).toBe("none")
    expect(
      parseLeadChangeLogQuery(new URLSearchParams({ action: "drop", person: "x,y", page: "-2" }))
    ).toMatchObject({ action: null, person: null, page: 1 })
  })

  it("uses a custom range when dates are given", () => {
    const parsed = parseLeadChangeLogQuery(
      new URLSearchParams({ from: "2026-12-01", to: "2026-12-05", range: "today" })
    )
    expect(parsed.range).toBe("custom")
    const window = leadChangeWindow(parsed)
    expect(window.start).not.toBeNull()
    expect(window.end).not.toBeNull()
  })
})

describe("leadChangeSearchPattern", () => {
  it("drops characters that would change the search filter", () => {
    expect(leadChangeSearchPattern("50%_a,(b)")).toBe("%50ab%")
  })
})

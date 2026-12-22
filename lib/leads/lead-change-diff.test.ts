import { describe, expect, it } from "vitest"

import type { LeadRow } from "@/lib/db/types"
import {
  customFieldValue,
  diffLeadRows,
  parseLeadFieldChanges,
} from "@/lib/leads/lead-change-diff"

function row(overrides: Partial<LeadRow> = {}): LeadRow {
  return {
    id: "lead-1",
    organization_id: "org-1",
    legacy_id: null,
    lead_date: "2026-12-01",
    lead_time: null,
    full_name: "Jens Jensen",
    email: "jens@example.dk",
    phone: "12345678",
    segment: "",
    company_name: "",
    address: "",
    zip_code: "",
    city: "",
    service_ids: [],
    service_labels: [],
    service_legacy: "",
    platform: "",
    meta_ad_id: "",
    meta_form_id: null,
    meta_extra: {},
    status: "new_waiting_call",
    won_date: null,
    sales_price: null,
    profit: null,
    ltv: null,
    source: "manual",
    locked_fields: [],
    custom_fields: {},
    form_steps_done: null,
    form_status: null,
    import_id: null,
    lead_funnel_id: null,
    funnel_source_label: null,
    created_at: "2026-12-01T10:00:00Z",
    updated_at: "2026-12-01T10:00:00Z",
    ...overrides,
  }
}

describe("diffLeadRows", () => {
  it("returns nothing when the save changed nothing", () => {
    expect(diffLeadRows(row(), row({ updated_at: "2026-12-02T10:00:00Z" }))).toEqual([])
  })

  it("treats empty text, null and blank text as the same empty value", () => {
    expect(diffLeadRows(row({ company_name: "" }), row({ company_name: "   " }))).toEqual([])
    expect(diffLeadRows(row({ lead_time: null }), row({ lead_time: "" }))).toEqual([])
  })

  it("records the old and new value of a status change", () => {
    expect(diffLeadRows(row(), row({ status: "won", won_date: "2026-12-03" }))).toEqual([
      { field: "status", from: "new_waiting_call", to: "won" },
      { field: "wonDate", from: null, to: "2026-12-03" },
    ])
  })

  it("compares prices as numbers even when the database returns text", () => {
    const before = row({ sales_price: "1500.00" as unknown as number })
    expect(diffLeadRows(before, row({ sales_price: 1500 }))).toEqual([])
    expect(diffLeadRows(before, row({ sales_price: 2000 }))).toEqual([
      { field: "salesPrice", from: 1500, to: 2000 },
    ])
  })

  it("records service labels as lists", () => {
    expect(
      diffLeadRows(row({ service_labels: ["Vinduer"] }), row({ service_labels: ["Vinduer", "Døre"] }))
    ).toEqual([{ field: "serviceIds", from: ["Vinduer"], to: ["Vinduer", "Døre"] }])
  })

  it("records each changed custom field and ignores untouched ones", () => {
    const before = row({ custom_fields: { note: "Ring mandag", size: 3, tags: ["a"] } })
    const after = row({ custom_fields: { note: "Ring tirsdag", size: 3, tags: ["a"], photo: "x.png" } })
    expect(diffLeadRows(before, after)).toEqual([
      { field: "custom:note", from: "Ring mandag", to: "Ring tirsdag" },
      { field: "custom:photo", from: null, to: "x.png" },
    ])
  })

  it("records a cleared custom field", () => {
    expect(
      diffLeadRows(row({ custom_fields: { note: "Hej" } }), row({ custom_fields: {} }))
    ).toEqual([{ field: "custom:note", from: "Hej", to: null }])
  })
})

describe("customFieldValue", () => {
  it("keeps numbers, booleans and lists, and trims text", () => {
    expect(customFieldValue(4)).toBe(4)
    expect(customFieldValue(false)).toBe(false)
    expect(customFieldValue([" a ", ""])).toEqual(["a"])
    expect(customFieldValue("  ")).toBeNull()
  })
})

describe("parseLeadFieldChanges", () => {
  it("returns null for rows saved before details were recorded", () => {
    expect(parseLeadFieldChanges(null)).toBeNull()
    expect(parseLeadFieldChanges({})).toBeNull()
  })

  it("keeps only well-formed entries", () => {
    expect(
      parseLeadFieldChanges([{ field: "status", from: "a", to: "b" }, { nope: true }, null])
    ).toEqual([{ field: "status", from: "a", to: "b" }])
  })
})

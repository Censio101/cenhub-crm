import { describe, expect, it } from "vitest"

import { getMetric } from "./metrics"
import {
  buildKpiLayout,
  cplMetricFor,
  dashboardHiddenMetrics,
  isMetricVisible,
  parseCplBasis,
  parseHiddenMetrics,
} from "./visible-metrics"

function describeLayout(hidden: Parameters<typeof buildKpiLayout>[0]) {
  return buildKpiLayout(hidden).map((card) =>
    card.kind === "single" ? card.id : card.ids.join("+")
  )
}

describe("parseHiddenMetrics", () => {
  it("keeps only hideable metric ids", () => {
    expect(parseHiddenMetrics(["profit", "revenue", "nope", "profit"])).toEqual(["profit"])
  })

  it("returns an empty list for non-arrays", () => {
    expect(parseHiddenMetrics(undefined)).toEqual([])
    expect(parseHiddenMetrics(null)).toEqual([])
    expect(parseHiddenMetrics("profit")).toEqual([])
  })
})

describe("buildKpiLayout", () => {
  it("merges CPL + Leads and LTV + CAC when all 10 metrics are visible", () => {
    expect(describeLayout([])).toEqual([
      "revenue",
      "profit",
      "roas",
      "customers",
      "adSpend",
      "closeRate",
      "cpl+leads",
      "ltv+cac",
    ])
  })

  it("separates LTV and CAC first when POAS is hidden", () => {
    expect(describeLayout(["profit"])).toEqual([
      "revenue",
      "roas",
      "customers",
      "adSpend",
      "closeRate",
      "cpl+leads",
      "ltv",
      "cac",
    ])
  })

  it("separates CPL and Leads too once only 8 metrics remain", () => {
    const cards = buildKpiLayout(["profit", "adSpend"] as never)
    expect(cards.every((card) => card.kind === "single")).toBe(true)
    expect(cards).toHaveLength(8)
  })

  it("puts CPQL where CPL was for a client on the qualified basis", () => {
    expect(describeLayout(dashboardHiddenMetrics([], "qualified"))).toEqual([
      "revenue",
      "profit",
      "roas",
      "customers",
      "adSpend",
      "closeRate",
      "cpql+leads",
      "ltv+cac",
    ])
  })
})

describe("cost per lead basis", () => {
  it("shows CPL and hides CPQL by default", () => {
    const hidden = dashboardHiddenMetrics([], "leads")
    expect(isMetricVisible("cpl", hidden)).toBe(true)
    expect(isMetricVisible("cpql", hidden)).toBe(false)
  })

  it("shows CPQL instead of CPL on the qualified basis, keeping other hidden metrics", () => {
    const hidden = dashboardHiddenMetrics(["profit"], "qualified")
    expect(isMetricVisible("cpl", hidden)).toBe(false)
    expect(isMetricVisible("cpql", hidden)).toBe(true)
    expect(isMetricVisible("profit", hidden)).toBe(false)
    expect(cplMetricFor("qualified")).toBe("cpql")
    expect(cplMetricFor("leads")).toBe("cpl")
  })

  it("reads only the two known bases", () => {
    expect(parseCplBasis("qualified")).toBe("qualified")
    expect(parseCplBasis("leads")).toBe("leads")
    expect(parseCplBasis(null)).toBe("leads")
    expect(parseCplBasis("other")).toBe("leads")
  })

  it("divides ad spend by qualified leads, and is empty without them", () => {
    const cpql = getMetric("cpql")
    const base = {
      leads: 40,
      customers: 2,
      revenue: 0,
      adSpend: 8000,
      profit: null,
      ltv: null,
      quotes: 0,
    }
    expect(cpql.compute({ ...base, qualified: 10 })).toBe(800)
    expect(cpql.compute({ ...base, qualified: 0 })).toBeNull()
    expect(getMetric("cpl").compute({ ...base, qualified: 10 })).toBe(200)
  })
})

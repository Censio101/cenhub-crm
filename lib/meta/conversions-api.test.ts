import { createHash } from "node:crypto"

import { afterEach, describe, expect, it, vi } from "vitest"

import type { LeadRow } from "@/lib/db/types"

const env = vi.hoisted(() => ({ live: true }))
vi.mock("@/lib/env/deploy-target", () => ({ isLiveProductionApp: () => env.live }))

import {
  CAPI_MAX_EVENT_AGE_MS,
  buildLeadEvent,
  isEventExpired,
  isMetaLeadId,
  isPermanentCapiError,
  matchLead,
  metaLeadIdFromLead,
  normalizePhoneForMeta,
  postCapiEvents,
  resolveEventTime,
} from "./conversions-api"

describe("isMetaLeadId", () => {
  it("accepts the 15 to 17 digit Meta lead ID", () => {
    expect(isMetaLeadId("123456789012345")).toBe(true)
    expect(isMetaLeadId("12345678901234567")).toBe(true)
    expect(isMetaLeadId(" 1234567890123456 ")).toBe(true)
  })

  it("rejects everything else (website leads, imports, webhook ids, empty)", () => {
    expect(isMetaLeadId("12345678901234")).toBe(false)
    expect(isMetaLeadId("123456789012345678")).toBe(false)
    expect(isMetaLeadId("hook:f1:abc")).toBe(false)
    expect(isMetaLeadId("")).toBe(false)
    expect(isMetaLeadId(null)).toBe(false)
    expect(isMetaLeadId(undefined)).toBe(false)
  })
})

const sha = (value: string) => createHash("sha256").update(value).digest("hex")
const lead = (partial: Record<string, unknown> = {}) =>
  ({
    legacy_id: "hook:f1:e260aafd-3ad0-4f2f",
    source: "landing",
    email: " Anna@Example.dk ",
    phone: "+45 20 11 22 33",
    custom_fields: {},
    created_at: "2026-12-28T08:38:17.000Z",
    ...partial,
  }) as Parameters<typeof matchLead>[0]

describe("metaLeadIdFromLead", () => {
  const id = (legacy_id: string | null, source: LeadRow["source"] = "manual") =>
    metaLeadIdFromLead({ legacy_id, source })

  it("finds the ID however the lead arrived", () => {
    expect(id("1178132838184170", "meta")).toBe("1178132838184170")
    expect(id("1178132838184170")).toBe("1178132838184170")
    expect(id("hook:1240da48-4064-4add-83aa-000000000000:123456789012345")).toBe("123456789012345")
  })

  it("does not mistake other IDs for one", () => {
    expect(id("hook:f1:88", "website")).toBeNull()
    expect(id("hook:f1:lead_1766900000000_x")).toBeNull()
    expect(id("lead-1766900000000")).toBeNull()
    expect(id(null)).toBeNull()
    // On a landing page a long number is the ID of the ad.
    expect(id("120330000000000", "landing")).toBeNull()
  })
})

describe("matchLead for a landing page", () => {
  const fbc = "fb.1.1766900000000.IwAR0AbC_def-ghij"

  it("uses the click, the browser ID and encrypted email and phone", () => {
    const match = matchLead(lead({ custom_fields: { fbc, fbp: "fb.1.1766900000000.123456" } }))
    expect(match).toEqual({
      kind: "click",
      userData: {
        fbc,
        fbp: "fb.1.1766900000000.123456",
        em: [sha("anna@example.dk")],
        ph: [sha("4520112233")],
      },
      original: { event_name: "Lead", event_time: 1_798_447_097, event_id: "e260aafd-3ad0-4f2f" },
    })
  })

  it("builds the click from fbclid, also under a numbered key, without changing its letters", () => {
    const match = matchLead(lead({ custom_fields: { fbc: "", fbclid_2: "IwAR0AbC_def-ghij" } }))
    expect(match?.userData.fbc).toBe("fb.1.1798447097000.IwAR0AbC_def-ghij")
  })

  it("leaves out what is missing or broken", () => {
    const match = matchLead(lead({ email: "", phone: "12", custom_fields: { fbc, fbp: "x" } }))
    expect(match?.userData).toEqual({ fbc })
  })

  it("does not match a lead without a click, even with an email", () => {
    expect(matchLead(lead())).toBeNull()
    expect(matchLead(lead({ custom_fields: { fbp: "fb.1.1766900000000.1", fbc: "test" } }))).toBeNull()
  })
})

describe("normalizePhoneForMeta", () => {
  it("always gives digits with a country code", () => {
    expect(normalizePhoneForMeta("20 11 22 33")).toBe("4520112233")
    expect(normalizePhoneForMeta("+45 20112233")).toBe("4520112233")
    expect(normalizePhoneForMeta("0045 20112233")).toBe("4520112233")
    expect(normalizePhoneForMeta("4520112233")).toBe("4520112233")
    expect(normalizePhoneForMeta("+298 123456")).toBe("298123456")
    expect(normalizePhoneForMeta("123")).toBeNull()
    expect(normalizePhoneForMeta("")).toBeNull()
  })
})

describe("buildLeadEvent", () => {
  const base = { eventId: "evt-1", eventTimeMs: 1_761_750_000_900 }
  const match = { kind: "lead_id" as const, userData: { lead_id: "12345678901234567" } }

  it("follows Meta's CRM payload for a lead with a Meta lead ID", () => {
    const event = buildLeadEvent({ ...base, eventName: "Purchase", match, value: 25_000 })
    expect(event).toEqual({
      event_name: "Purchase",
      event_time: 1_761_750_000,
      event_id: "evt-1",
      action_source: "system_generated",
      user_data: { lead_id: "12345678901234567" },
      custom_data: {
        event_source: "crm",
        lead_event_source: "Censio CRM",
        value: 25_000,
        currency: "DKK",
      },
    })
    // Text, so a 17 digit ID never loses digits.
    expect(JSON.stringify(event)).toContain('"lead_id":"12345678901234567"')
  })

  it("only gives a won lead a value, and leaves Meta's CRM fields out for a landing page", () => {
    const qualified = buildLeadEvent({ ...base, eventName: "Qualified", match })
    expect(qualified.custom_data).toEqual({ event_source: "crm", lead_event_source: "Censio CRM" })
    const click = matchLead(lead({ custom_fields: { fbclid: "IwAR0AbC_def-ghij" } }))!
    expect(buildLeadEvent({ ...base, eventName: "Qualified", match: click }).custom_data).toBeUndefined()
    expect(
      buildLeadEvent({ ...base, eventName: "Purchase", match: click, value: 100 }).custom_data
    ).toEqual({ value: 100, currency: "DKK" })
  })
})

describe("event timing", () => {
  const NOW = Date.UTC(2026, 9, 29, 12, 0, 0)

  it("never places the event before the lead existed", () => {
    expect(resolveEventTime({ nowMs: NOW, leadCreatedMs: NOW - 5000 })).toBe(NOW)
    expect(resolveEventTime({ nowMs: NOW, leadCreatedMs: NOW + 60_000 })).toBe(NOW + 61_000)
    expect(resolveEventTime({ nowMs: NOW, leadCreatedMs: null })).toBe(NOW)
  })

  it("expires events older than Meta's 7 day limit", () => {
    expect(isEventExpired(NOW - 6 * 24 * 3600 * 1000, NOW)).toBe(false)
    expect(isEventExpired(NOW - CAPI_MAX_EVENT_AGE_MS, NOW)).toBe(false)
    expect(isEventExpired(NOW - CAPI_MAX_EVENT_AGE_MS - 1, NOW)).toBe(true)
    expect(isEventExpired(NOW - 8 * 24 * 3600 * 1000, NOW)).toBe(true)
  })
})

describe("isPermanentCapiError", () => {
  it("treats an invalid parameter (code 100) as permanent and others as temporary", () => {
    expect(isPermanentCapiError({ error: { code: 100 } })).toBe(true)
    expect(isPermanentCapiError({ error: { code: 190 } })).toBe(false)
    expect(isPermanentCapiError({ error: { code: 4 } })).toBe(false)
    expect(isPermanentCapiError(null)).toBe(false)
  })
})

describe("postCapiEvents", () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    env.live = true
  })

  const event = buildLeadEvent({
    eventName: "Purchase",
    eventId: "e",
    eventTimeMs: 1_000_000,
    match: { kind: "lead_id", userData: { lead_id: "123456789012345" } },
    value: 10,
  })

  it("lets local and staging send test events only", async () => {
    env.live = false
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ events_received: 1 })))
    vi.stubGlobal("fetch", fetchMock)
    expect((await postCapiEvents("999", "tok", [event])).ok).toBe(false)
    expect((await postCapiEvents("999", "tok", [event], { testEventCode: "  " })).ok).toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
    expect((await postCapiEvents("999", "tok", [event], { testEventCode: "TEST1" })).ok).toBe(true)
  })

  it("posts to the pixel's events edge with the token, and a test code when given", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ events_received: 1 }), { status: 200 })
    )
    vi.stubGlobal("fetch", fetchMock)

    const result = await postCapiEvents("999", "tok", [event], { testEventCode: "TEST123" })

    expect(result.ok).toBe(true)
    const [url, init] = fetchMock.mock.calls[0]
    expect(String(url)).toMatch(/graph\.facebook\.com\/v[\d.]+\/999\/events$/)
    const body = JSON.parse(String((init as RequestInit).body))
    expect(body).toMatchObject({ access_token: "tok", test_event_code: "TEST123" })
    expect(body.data).toHaveLength(1)
  })

  it("reports Meta's error and whether it is worth retrying", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ error: { message: "Invalid lead_id", code: 100 } }), {
          status: 400,
        })
      )
    )
    const result = await postCapiEvents("999", "tok", [event])
    expect(result).toMatchObject({ ok: false, error: "Invalid lead_id", permanent: true })
  })

  it("never throws when Meta cannot be reached", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network down")))
    const result = await postCapiEvents("999", "tok", [event])
    expect(result).toMatchObject({ ok: false, error: "network down", permanent: false })
  })
})

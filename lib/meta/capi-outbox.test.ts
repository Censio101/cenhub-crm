import { beforeEach, describe, expect, it, vi } from "vitest"

import type { LeadRow } from "@/lib/db/types"

type Row = Record<string, unknown>

const mocks = vi.hoisted(() => ({
  config: null as null | Record<string, unknown>,
  live: true,
  /** The event table. Like the real one, it takes each step of a lead only once. */
  events: [] as Array<Record<string, unknown>>,
  lead: null as null | Record<string, unknown>,
  post: vi.fn(),
}))

function fakeAdmin() {
  return {
    from: (table: string) => {
      if (table === "leads") {
        const query = {
          select: () => query,
          eq: () => query,
          is: () => query,
          maybeSingle: async () => ({ data: mocks.lead, error: null }),
        }
        return query
      }
      return {
        insert: (payload: Row) => ({
          select: () => ({
            single: async () => {
              const taken = mocks.events.some(
                (e) => e.lead_id === payload.lead_id && e.event_name === payload.event_name
              )
              if (taken) return { data: null, error: { code: "23505", message: "duplicate" } }
              const row = { id: `evt-${mocks.events.length + 1}`, attempts: 0, ...payload }
              mocks.events.push(row)
              return { data: row, error: null }
            },
          }),
        }),
        update: (patch: Row) => {
          let hits = mocks.events
          const apply = () => {
            hits.forEach((e) => Object.assign(e, patch))
            return { data: hits.map((e) => ({ ...e })), error: null }
          }
          const query = {
            eq: (column: string, value: unknown) => {
              hits = hits.filter((e) => e[column] === value)
              return query
            },
            in: (column: string, values: unknown[]) => {
              hits = hits.filter((e) => values.includes(e[column]))
              return query
            },
            lt: (column: string, value: string) => {
              hits = hits.filter((e) => String(e[column]) < value)
              return query
            },
            select: () => query,
            maybeSingle: async () => {
              const { data } = apply()
              return { data: data[0] ?? null, error: null }
            },
            then: (resolve: (result: unknown) => void) => resolve(apply()),
          }
          return query
        },
        select: () => {
          const query = {
            in: (column: string, values: unknown[]) => {
              rows = rows.filter((e) => values.includes(e[column]))
              return query
            },
            lt: () => query,
            order: () => query,
            limit: async () => ({ data: rows.map((e) => ({ ...e })), error: null }),
          }
          let rows = mocks.events
          return query
        },
      }
    },
  }
}

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => fakeAdmin() }))
vi.mock("@/lib/env/deploy-target", () => ({ isLiveProductionApp: () => mocks.live }))
vi.mock("@/lib/db/meta-config-repository", () => ({
  getMetaConfigRow: async () => mocks.config,
}))
vi.mock("@/lib/meta/resolve-page-access-token", () => ({
  resolveMarketingAccessTokenForConfig: () => "token",
}))
vi.mock("next/server", () => ({
  // Outside a web request `after` throws; the outbox must then just run the task itself.
  after: () => {
    throw new Error("after called outside a request scope")
  },
}))
vi.mock("@/lib/meta/conversions-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/meta/conversions-api")>()),
  postCapiEvents: mocks.post,
}))

import {
  flushPendingCapiEvents,
  leadStepsToReport,
  queueLeadStageEvents,
  runAfterResponse,
  type CapiEventRow,
  sendQueuedCapiEvent,
} from "./capi-outbox"

const DAY = 24 * 3600 * 1000
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString()
const FUNNEL = "1240da48-4064-4add-8300-000000000000"

function lead(partial: Partial<LeadRow> = {}): LeadRow {
  return {
    id: "lead-1",
    organization_id: "org-1",
    legacy_id: "1234567890123456",
    status: "won",
    sales_price: 25_000,
    source: "manual",
    email: "anna@example.dk",
    phone: "+45 20 11 22 33",
    custom_fields: {},
    lead_date: ago(3).slice(0, 10),
    lead_time: "10:00",
    created_at: ago(3),
    ...partial,
  } as LeadRow
}

const landing = (partial: Partial<LeadRow> = {}) =>
  lead({
    source: "landing",
    legacy_id: `hook:${FUNNEL}:e260aafd-3ad0-4f2f-9dce-9f5d8f076aec`,
    custom_fields: { fbc: "fb.1.1766900000000.IwAR0abcdefghij" },
    ...partial,
  })

/** Saves a lead and returns the names Meta received, in order. */
async function save(current: LeadRow, previous: Parameters<typeof queueLeadStageEvents>[1]) {
  mocks.lead = current as unknown as Row
  await queueLeadStageEvents(current, previous)
  return sent()
}
const sent = () => mocks.post.mock.calls.map((call) => call[2][0].event_name)
const before = (status: string, sales_price: number | null = null) => ({ status, sales_price })
const OK = { ok: true, status: 200, body: { events_received: 1 }, error: null, permanent: false }
const DOWN = { ok: false, status: 500, body: null, error: "temporary", permanent: false }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.config = { capi_enabled: true, meta_pixel_id: "999" }
  mocks.live = true
  mocks.events = []
  mocks.lead = null
  mocks.post.mockResolvedValue(OK)
})

describe("which leads are reported", () => {
  it.each([
    ["a Meta form", { source: "meta", legacy_id: "1234567890123456" }],
    ["Make", { source: "manual", legacy_id: "1234567890123456" }],
    ["Make, with the ID sent as externalId", { source: "manual", legacy_id: `hook:${FUNNEL}:123456789012345` }],
  ] as const)("a won lead from %s is sent with its Meta lead ID", async (_name, patch) => {
    expect(await save(lead(patch), before("call_2"))).toEqual(["New lead", "Qualified", "Purchase"])
    const [pixelId, token, [event]] = mocks.post.mock.calls[2]
    expect([pixelId, token]).toEqual(["999", "token"])
    expect(event.user_data).toEqual({ lead_id: patch.legacy_id.split(":").pop() })
    expect(event.custom_data).toMatchObject({ value: 25_000, currency: "DKK", event_source: "crm" })
    expect(mocks.events.every((e) => e.status === "sent")).toBe(true)
  })

  it("a won landing page lead is sent with its ad click, without 'New lead'", async () => {
    expect(await save(landing(), before("proposal_sent"))).toEqual(["Qualified", "Purchase"])
    const event = mocks.post.mock.calls[1][2][0]
    expect(event.user_data.fbc).toBe("fb.1.1766900000000.IwAR0abcdefghij")
    expect(event.user_data.lead_id).toBeUndefined()
    // Contact details are read when sending, never stored with the event.
    expect(JSON.stringify(mocks.events)).not.toContain("anna@example.dk")
  })

  it("a won lead that did not come from Meta is recorded as skipped", async () => {
    const website = lead({ source: "website", legacy_id: `hook:${FUNNEL}:88` })
    expect(await save(website, before("call_1"))).toEqual([])
    expect(mocks.events).toMatchObject([
      { event_name: "Purchase", status: "skipped", skip_reason: "not_from_meta" },
    ])
  })
})

describe("when a step is reported", () => {
  it("reports a new Meta lead at once, but not a landing page lead or an old one", () => {
    const names = (row: LeadRow) => leadStepsToReport(row, null).map((step) => step.eventName)
    expect(names(lead({ status: "new_waiting_call" }))).toEqual(["New lead"])
    expect(names(landing({ status: "new_waiting_call" }))).toEqual([])
    // Old Meta leads fetched today: saved now, but they arrived weeks ago.
    const old = { status: "new_waiting_call", lead_date: ago(30).slice(0, 10), created_at: ago(0) }
    expect(names(lead(old))).toEqual([])
  })

  it("sends each step once over the life of a lead", async () => {
    await save(lead({ status: "new_waiting_call", sales_price: null }), null)
    await save(lead({ status: "call_1", sales_price: null }), before("new_waiting_call"))
    await save(lead({ status: "proposal_sent", sales_price: null }), before("call_1"))
    await save(lead(), before("proposal_sent"))
    await save(lead({ status: "lost" }), before("won", 25_000))
    expect(await save(lead(), before("lost", 25_000))).toEqual(["New lead", "Qualified", "Purchase"])
  })

  it("waits for a sales price, then reports the sale", async () => {
    expect(await save(lead({ sales_price: null }), before("call_3"))).not.toContain("Purchase")
    await save(lead({ sales_price: 0 }), before("won"))
    expect(sent()).not.toContain("Purchase")
    expect(await save(lead(), before("won"))).toContain("Purchase")
  })

  it("does not report an old sale when a lead that was already won is edited", () => {
    expect(leadStepsToReport(lead(), before("won", 25_000))).toEqual([])
    expect(leadStepsToReport(lead({ sales_price: 30_000 }), before("won", 25_000))).toEqual([])
  })

  it("leaves out Qualified after 28 days, but still reports the sale", async () => {
    const old = lead({ created_at: ago(40), lead_date: ago(40).slice(0, 10) })
    expect(await save(old, before("call_5"))).toEqual(["Purchase"])
  })
})

describe("a step that was skipped before", () => {
  const imported = (partial: Partial<LeadRow> = {}) =>
    lead({ source: "import", legacy_id: null, created_at: ago(69), lead_date: ago(78).slice(0, 10), ...partial })

  it("is sent once the lead can be matched, and never a second time", async () => {
    expect(await save(imported(), before("call_5"))).toEqual([])
    expect(mocks.events).toMatchObject([{ status: "skipped", skip_reason: "not_from_meta" }])

    const fixed = imported({ legacy_id: "1980700602626642" })
    expect(await save(fixed, before("call_5", 25_000))).toEqual(["Purchase"])
    expect(mocks.events).toHaveLength(1)
    expect(mocks.events[0]).toMatchObject({ status: "sent", skip_reason: null, value: 25_000 })
    expect(mocks.post.mock.calls[0][2][0].user_data).toEqual({ lead_id: "1980700602626642" })

    expect(await save(fixed, before("call_5", 25_000))).toEqual(["Purchase"])
  })

  it("stays skipped while nothing changed, and a refused step is not sent again", async () => {
    await save(imported(), before("call_5"))
    await save(imported(), before("call_5"))
    expect(mocks.events).toHaveLength(1)
    expect(sent()).toEqual([])

    mocks.events[0] = { ...mocks.events[0], status: "failed", attempts: 60 }
    await save(imported({ legacy_id: "1980700602626642" }), before("call_5"))
    expect(sent()).toEqual([])
  })
})

describe("order", () => {
  it("gives the steps rising times", async () => {
    await save(lead(), before("call_1"))
    const times = mocks.post.mock.calls.map((call) => call[2][0].event_time)
    expect(times).toEqual([...times].sort())
    expect(new Set(times).size).toBe(3)
    expect(Math.max(...times)).toBeLessThanOrEqual(Math.ceil(Date.now() / 1000))
  })

  it("holds back later steps while an earlier one fails, then sends them in order", async () => {
    mocks.post.mockResolvedValue(DOWN)
    expect(await save(lead(), before("call_1"))).toEqual(["New lead"])
    expect(mocks.events.map((e) => e.status)).toEqual(["failed", "pending", "pending"])

    expect(await flushPendingCapiEvents(fakeAdmin() as never)).toMatchObject({ failed: 1, waiting: 2 })
    mocks.post.mockClear()
    mocks.post.mockResolvedValue(OK)
    expect(await flushPendingCapiEvents(fakeAdmin() as never)).toMatchObject({ sent: 3 })
    expect(sent()).toEqual(["New lead", "Qualified", "Purchase"])
  })
})

describe("when nothing may be sent", () => {
  it("does nothing while the switch is off", async () => {
    mocks.config = { capi_enabled: false, meta_pixel_id: "999" }
    expect(await save(lead(), before("call_1"))).toEqual([])
    expect(mocks.events).toEqual([])
  })

  it("shows the sale as skipped without a pixel", async () => {
    mocks.config = { capi_enabled: true, meta_pixel_id: "" }
    expect(await save(lead(), before("call_1"))).toEqual([])
    expect(mocks.events).toMatchObject([{ event_name: "Purchase", skip_reason: "no_pixel" }])
  })

  it("never sends from local or staging, not even waiting events", async () => {
    mocks.live = false
    expect(await save(lead(), before("call_1"))).toEqual([])
    expect(mocks.events.every((e) => e.skip_reason === "not_production")).toBe(true)
    mocks.events.forEach((e) => (e.status = "pending"))
    await flushPendingCapiEvents(fakeAdmin() as never)
    expect(sent()).toEqual([])
  })
})

describe("sendQueuedCapiEvent", () => {
  const row = (partial: Partial<CapiEventRow> = {}) => {
    const event = {
      id: "evt-9",
      organization_id: "org-1",
      lead_id: "lead-1",
      meta_lead_id: "1234567890123456",
      event_name: "Purchase",
      event_time: ago(0),
      value: 100,
      currency: "DKK",
      status: "pending",
      attempts: 0,
      last_error: null,
      skip_reason: null,
      created_at: ago(0),
      sent_at: null,
      ...partial,
    } as CapiEventRow
    mocks.events = [event as unknown as Row]
    return event
  }
  const send = (event: CapiEventRow) =>
    sendQueuedCapiEvent(fakeAdmin() as never, event, { pixelId: "9", token: "t" })

  it("expires an event older than 7 days", async () => {
    mocks.lead = lead() as unknown as Row
    expect(await send(row({ event_time: ago(9) }))).toBe("expired")
    expect(sent()).toEqual([])
  })

  it("does not send a lead that was deleted in the meantime", async () => {
    expect(await send(row())).toBe("skipped")
    expect(mocks.events[0]).toMatchObject({ status: "skipped", skip_reason: "lead_deleted" })
    expect(sent()).toEqual([])
  })

  it("stops retrying an event Meta rejects as invalid", async () => {
    mocks.lead = lead() as unknown as Row
    mocks.post.mockResolvedValue({ ...DOWN, error: "Invalid lead_id", permanent: true })
    expect(await send(row())).toBe("failed")
    expect(mocks.events[0]).toMatchObject({ attempts: 60, last_error: "Invalid lead_id" })
  })
})

describe("runAfterResponse", () => {
  it("runs the task even outside a request, and a failing task never throws", async () => {
    const ran = vi.fn()
    runAfterResponse(async () => ran())
    runAfterResponse(async () => {
      throw new Error("boom")
    })
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(ran).toHaveBeenCalledTimes(1)
  })
})

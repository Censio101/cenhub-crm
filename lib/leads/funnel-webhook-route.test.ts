import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  createLead: vi.fn(),
  findLeadIdByLegacyId: vi.fn(),
  getLeadById: vi.fn(),
  sendLeadWelcomeEmail: vi.fn(),
  resolveLeadSheetForOrganization: vi.fn(),
  listCustomFieldDefs: vi.fn(),
  resolveOrganizationServices: vi.fn(),
  getOrganizationServiceAliasMap: vi.fn(),
  captureFunnelSample: vi.fn(),
  recordFunnelSampleError: vi.fn(),
  funnel: {
    id: "f1",
    name: "Test Funnel",
    organization_id: "org1",
    enabled: true,
    webhook_secret: "secret",
    platform: "website",
    field_mapping: {} as Record<string, string>,
    data_format: "ours" as "ours" | "own",
    sample_listening_until: null as string | null,
    sheet_source_label: null as string | null,
  },
}))

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }))
vi.mock("@/lib/db/lead-funnels-repository", () => ({
  getLeadFunnelById: async () => mocks.funnel,
  isFunnelListening: (funnel: { sample_listening_until: string | null }) =>
    Boolean(funnel.sample_listening_until && new Date(funnel.sample_listening_until) > new Date()),
  captureFunnelSample: mocks.captureFunnelSample,
  recordFunnelSampleError: mocks.recordFunnelSampleError,
}))
vi.mock("@/lib/db/leads-repository", () => ({
  createLead: mocks.createLead,
  findLeadIdByLegacyId: mocks.findLeadIdByLegacyId,
  getLeadById: mocks.getLeadById,
}))
vi.mock("@/lib/leads/send-lead-welcome", async (original) => ({
  isFormFinished: (await original<typeof import("@/lib/leads/send-lead-welcome")>()).isFormFinished,
  sendLeadWelcomeEmail: mocks.sendLeadWelcomeEmail,
}))
vi.mock("@/lib/db/services-repository", () => ({
  resolveOrganizationServices: mocks.resolveOrganizationServices,
}))
vi.mock("@/lib/db/service-aliases-repository", () => ({
  getOrganizationServiceAliasMap: mocks.getOrganizationServiceAliasMap,
}))
vi.mock("@/lib/db/lead-sheet-repository", () => ({
  resolveLeadSheetForOrganization: mocks.resolveLeadSheetForOrganization,
  listCustomFieldDefs: mocks.listCustomFieldDefs,
}))
vi.mock("@/lib/meta/capi-outbox", () => ({
  runAfterResponse: (task: () => Promise<void>) => {
    void task()
  },
}))
vi.mock("@/lib/leads/notify-new-lead", () => ({
  notifyNewLeadFromFunnelWebhook: vi.fn().mockResolvedValue(undefined),
  logLeadNotifySkippedFromWebhook: vi.fn().mockResolvedValue(undefined),
  logLeadNotifySteppedFormDisabled: vi.fn().mockResolvedValue(undefined),
}))
vi.mock("@/lib/leads/funnel-webhook-meta-merge", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/leads/funnel-webhook-meta-merge")>()
  return {
    ...actual,
    mergeFunnelWebhookIntoExistingMetaLead: vi.fn().mockResolvedValue(true),
  }
})
vi.mock("@/lib/db/organizations-repository", () => ({
  getOrganizationById: vi.fn().mockResolvedValue({
    id: "org1",
    primary_contact_email: "client@test.dk",
  }),
}))

import { POST } from "@/app/api/webhooks/funnels/[funnelId]/route"

const context = { params: Promise.resolve({ funnelId: "f1" }) }

function post(body: Record<string, unknown>, token = "secret") {
  return POST(
    new Request("http://localhost/api/webhooks/funnels/f1", {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
    context
  )
}

const base = { fullName: "Jane Doe", email: "jane@example.com", phone: "12345678" }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.funnel.sample_listening_until = null
  mocks.funnel.field_mapping = {}
  mocks.funnel.data_format = "ours"
  mocks.captureFunnelSample.mockResolvedValue(true)
  mocks.createLead.mockImplementation(async (_s, _o, lead) => ({ ...lead, id: "lead-new" }))
  mocks.findLeadIdByLegacyId.mockResolvedValue(null)
  mocks.resolveLeadSheetForOrganization.mockResolvedValue(null)
  mocks.listCustomFieldDefs.mockReturnValue([])
  mocks.getOrganizationServiceAliasMap.mockResolvedValue(new Map())
  mocks.resolveOrganizationServices.mockResolvedValue([
    {
      id: "tagdaekning",
      nameDa: "Tagdækning",
      nameEn: "Roofing",
      source: "category",
      categoryNames: [],
    },
    { id: "vvs", nameDa: "VVS", nameEn: "Plumbing", source: "manual", categoryNames: [] },
  ])
})

describe("funnel webhook", () => {
  it("rejects a wrong token", async () => {
    const res = await post(base, "wrong")
    expect(res.status).toBe(401)
    expect(mocks.createLead).not.toHaveBeenCalled()
  })

  it("rejects the webhook secret when it is only in the query string", async () => {
    const res = await POST(
      new Request("http://localhost/api/webhooks/funnels/f1?token=secret", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(base),
      }),
      context
    )
    expect(res.status).toBe(401)
    expect(mocks.createLead).not.toHaveBeenCalled()
  })

  it("creates a lead without protection when no externalId is sent", async () => {
    const res = await post(base)
    expect(res.status).toBe(201)
    expect(mocks.findLeadIdByLegacyId).not.toHaveBeenCalled()
    expect(mocks.createLead.mock.calls[0][3]).toEqual({
      legacyId: null,
      leadFunnelId: "f1",
      funnelSourceLabel: "Test Funnel",
      audit: { source: "webhook" },
    })
  })

  it("stores the externalId as a funnel-scoped legacy id", async () => {
    const res = await post({ ...base, externalId: "form-123" })
    expect(res.status).toBe(201)
    expect(mocks.createLead.mock.calls[0][3]).toEqual({
      legacyId: "hook:f1:form-123",
      leadFunnelId: "f1",
      funnelSourceLabel: "Test Funnel",
      audit: { source: "webhook" },
    })
  })

  it("matches services by slug or name and warns about unknown ones", async () => {
    const res = await post({ ...base, serviceIds: ["Tagdækning", "vvs", "Moon landing"] })
    expect(res.status).toBe(201)
    expect(mocks.createLead.mock.calls[0][2].serviceIds).toEqual(["tagdaekning", "vvs"])
    const body = await res.json()
    expect(body.warnings).toEqual([
      expect.objectContaining({ field: "serviceIds", message: "Unknown service: Moon landing" }),
    ])
  })

  it("accepts services as one text", async () => {
    await post({ ...base, serviceIds: "Roofing, VVS" })
    expect(mocks.createLead.mock.calls[0][2].serviceIds).toEqual(["tagdaekning", "vvs"])
  })

  it("returns the original lead for a repeated externalId without creating another", async () => {
    mocks.findLeadIdByLegacyId.mockResolvedValue("lead-original")
    const res = await post({ ...base, externalId: "form-123" })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, leadId: "lead-original", duplicate: true })
    expect(mocks.createLead).not.toHaveBeenCalled()
  })

  it("merges into an existing Meta lead when metaAdId is the Meta leadgen id", async () => {
    mocks.findLeadIdByLegacyId.mockResolvedValueOnce("lead-from-meta")
    const res = await post({
      ...base,
      metaAdId: "120330000000000",
      serviceIds: ["vinduespuds"],
    })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      ok: true,
      leadId: "lead-from-meta",
      duplicate: true,
    })
    expect(mocks.createLead).not.toHaveBeenCalled()
  })

  it("resolves a concurrent duplicate through the unique index", async () => {
    mocks.findLeadIdByLegacyId.mockResolvedValueOnce(null).mockResolvedValueOnce("lead-winner")
    mocks.createLead.mockRejectedValueOnce({ code: "23505", message: "duplicate key" })
    const res = await post({ ...base, externalId: "form-123" })
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ leadId: "lead-winner", duplicate: true })
  })

  it("still fails on other insert errors", async () => {
    mocks.createLead.mockRejectedValueOnce(new Error("boom"))
    const res = await post({ ...base, externalId: "form-123" })
    expect(res.status).toBe(500)
  })

  it("saves custom columns from the client's sheet and reports skipped ones", async () => {
    const budgetDef = {
      id: "1",
      fieldKey: "budget",
      label: "Budget",
      fieldType: "number" as const,
      required: false,
      config: {},
    }
    mocks.resolveLeadSheetForOrganization.mockResolvedValue({
      template: { id: "t1", name: "Test", isSystemDefault: true, organizationId: null },
      columns: [{ kind: "custom" as const, customField: budgetDef }],
    })
    mocks.listCustomFieldDefs.mockReturnValue([budgetDef])
    const res = await post({
      ...base,
      customFields: { budget: "5 000", unknown_key: "x" },
    })
    expect(res.status).toBe(201)
    expect(mocks.createLead.mock.calls[0][2].customFields).toEqual({ budget: 5000 })
    const body = await res.json()
    expect(body.warnings).toEqual([expect.objectContaining({ field: "unknown_key" })])
  })

  it("saves a partial submission with no step total and keeps it as partial", async () => {
    mocks.resolveLeadSheetForOrganization.mockResolvedValue({
      template: { id: "t1", formPartialSteps: true, formStepsColumn: false, formStepsTotal: null },
      columns: [],
    })
    const res = await post({ ...base, status: "partial", externalId: "form-9" })
    expect(res.status).toBe(201)
    const saved = mocks.createLead.mock.calls[0][2]
    expect(saved.formStatus).toBe("partial")
    expect(saved.formStepsDone).toBeUndefined()
    expect(mocks.createLead.mock.calls[0][3].legacyId).toBe("hook:f1:form-9")
    expect((await res.json()).warnings).toBeUndefined()
  })

  it("warns when a partial submission has no lead id to find it again", async () => {
    mocks.resolveLeadSheetForOrganization.mockResolvedValue({
      template: { id: "t1", formPartialSteps: true, formStepsColumn: false, formStepsTotal: null },
      columns: [],
    })
    const res = await post({ ...base, status: "partial" })
    expect(res.status).toBe(201)
    expect((await res.json()).warnings).toEqual([expect.objectContaining({ field: "externalId" })])
  })

  it("ignores the status when partial steps is off, even if the column is on", async () => {
    mocks.resolveLeadSheetForOrganization.mockResolvedValue({
      template: { id: "t1", formPartialSteps: false, formStepsColumn: true, formStepsTotal: null },
      columns: [],
    })
    const res = await post({ ...base, status: "partial", externalId: "form-9" })
    expect(res.status).toBe(201)
    expect(mocks.createLead.mock.calls[0][2].formStatus).toBeUndefined()
  })

  it("does not read a step count when there is no total", async () => {
    mocks.resolveLeadSheetForOrganization.mockResolvedValue({
      template: { id: "t1", formPartialSteps: true, formStepsColumn: false, formStepsTotal: null },
      columns: [],
    })
    const res = await post({ ...base, stepsCompleted: 2 })
    expect(res.status).toBe(201)
    expect(mocks.createLead.mock.calls[0][2].formStepsDone).toBeUndefined()
  })

  it("keeps the step count in charge for clients with a saved total, ignoring any status field", async () => {
    mocks.resolveLeadSheetForOrganization.mockResolvedValue({
      template: { id: "t1", formPartialSteps: true, formStepsColumn: true, formStepsTotal: 8 },
      columns: [],
    })
    const res = await post({ ...base, stepsCompleted: 3, status: "complete", externalId: "form-7" })
    expect(res.status).toBe(201)
    const saved = mocks.createLead.mock.calls[0][2]
    expect(saved.formStepsDone).toBe(3)
    expect(saved.formStatus).toBeUndefined()
  })

  it("still clamps to the saved total for clients who already set one", async () => {
    mocks.resolveLeadSheetForOrganization.mockResolvedValue({
      template: { id: "t1", formPartialSteps: true, formStepsColumn: true, formStepsTotal: 8 },
      columns: [],
    })
    const res = await post({ ...base, stepsCompleted: 12 })
    expect(res.status).toBe(201)
    expect(mocks.createLead.mock.calls[0][2].formStepsDone).toBe(8)
  })

  it("falls back to today and warns when leadDate is unreadable", async () => {
    const res = await post({ ...base, leadDate: "last tuesday" })
    expect(res.status).toBe(201)
    const body = await res.json()
    expect(body.warnings).toEqual([expect.objectContaining({ field: "leadDate" })])
  })
})

describe("funnel webhook while listening for a sample", () => {
  const listening = () => new Date(Date.now() + 60_000).toISOString()

  function raw(body: string, contentType: string) {
    return POST(
      new Request("http://localhost/api/webhooks/funnels/f1", {
        method: "POST",
        headers: { authorization: "Bearer secret", "content-type": contentType },
        body,
      }),
      context
    )
  }

  it("stores the request as the sample and does not create a lead", async () => {
    mocks.funnel.sample_listening_until = listening()
    const res = await post({ "Your Name": "Jane", note: "hi" })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, sample: true })
    expect(mocks.captureFunnelSample).toHaveBeenCalledWith(expect.anything(), "f1", {
      "Your Name": "Jane",
      note: "hi",
    })
    expect(mocks.createLead).not.toHaveBeenCalled()
  })

  it("captures a payload that would not be a valid lead", async () => {
    mocks.funnel.sample_listening_until = listening()
    const res = await post({ contact: { anything: "goes" } })
    expect(res.status).toBe(200)
    expect(mocks.createLead).not.toHaveBeenCalled()
  })

  it("saves the request as a normal lead when another request won the race", async () => {
    mocks.funnel.sample_listening_until = listening()
    mocks.captureFunnelSample.mockResolvedValue(false)
    const res = await post(base)
    expect(res.status).toBe(201)
    expect(mocks.createLead).toHaveBeenCalledTimes(1)
  })

  it("ignores an expired listening window", async () => {
    mocks.funnel.sample_listening_until = new Date(Date.now() - 1000).toISOString()
    const res = await post(base)
    expect(res.status).toBe(201)
    expect(mocks.captureFunnelSample).not.toHaveBeenCalled()
  })

  it("never captures a request with the wrong token", async () => {
    mocks.funnel.sample_listening_until = listening()
    const res = await post(base, "wrong")
    expect(res.status).toBe(401)
    expect(mocks.captureFunnelSample).not.toHaveBeenCalled()
  })

  it("reads a form-encoded sample", async () => {
    mocks.funnel.sample_listening_until = listening()
    const res = await raw("Full+Name=Jane&e-mail=j%40x.dk", "application/x-www-form-urlencoded")
    expect(res.status).toBe(200)
    expect(mocks.captureFunnelSample.mock.calls[0][2]).toEqual({
      "Full Name": "Jane",
      "e-mail": "j@x.dk",
    })
  })

  it("explains why an unreadable request could not be the sample", async () => {
    mocks.funnel.sample_listening_until = listening()
    const res = await raw("[1,2]", "application/json")
    expect(res.status).toBe(400)
    expect(mocks.recordFunnelSampleError).toHaveBeenCalledWith(
      expect.anything(),
      "f1",
      expect.stringContaining("JSON object")
    )
    expect(mocks.captureFunnelSample).not.toHaveBeenCalled()
  })

  it("refuses a sample that is too large", async () => {
    mocks.funnel.sample_listening_until = listening()
    const res = await post({ blob: "x".repeat(60_000) })
    expect(res.status).toBe(413)
    expect(mocks.recordFunnelSampleError).toHaveBeenCalled()
    expect(mocks.captureFunnelSample).not.toHaveBeenCalled()
  })

  it("accepts a form-encoded lead when not listening", async () => {
    const res = await raw(
      "fullName=Jane&email=j%40x.dk&phone=1",
      "application/x-www-form-urlencoded"
    )
    expect(res.status).toBe(201)
    expect(mocks.createLead).toHaveBeenCalledTimes(1)
  })
})

describe("funnel webhook data format", () => {
  const theirs = { "Your Name": "Jane", contact: { mail: "j@x.dk" } }
  const mapping = { fullName: "Your Name", email: "contact.mail" }

  it("applies the saved mapping when the funnel page format is selected", async () => {
    mocks.funnel.field_mapping = mapping
    mocks.funnel.data_format = "own"
    const res = await post(theirs)
    expect(res.status).toBe(201)
    expect(mocks.createLead.mock.calls[0][2]).toMatchObject({
      fullName: "Jane",
      email: "j@x.dk",
    })
  })

  it("keeps the mapping saved but ignores it in our webhook format", async () => {
    mocks.funnel.field_mapping = mapping
    mocks.funnel.data_format = "ours"
    const res = await post(theirs)
    expect(res.status).toBe(422)
    expect(mocks.createLead).not.toHaveBeenCalled()
    expect(mocks.funnel.field_mapping).toEqual(mapping)
  })
})

describe("welcome email to the lead", () => {
  const partialSteps = {
    template: { id: "t1", formPartialSteps: true, formStepsColumn: false, formStepsTotal: null },
    columns: [],
  }
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

  it("is sent for a new lead, but not for a repeated submit", async () => {
    await post({ ...base, externalId: "w1" })
    await settle()
    expect(mocks.sendLeadWelcomeEmail).toHaveBeenCalledTimes(1)
    expect(mocks.sendLeadWelcomeEmail.mock.calls[0][1]).toMatchObject({
      organizationId: "org1",
      funnelId: "f1",
    })
    mocks.findLeadIdByLegacyId.mockResolvedValue("lead-1")
    await post({ ...base, externalId: "w1" })
    await settle()
    expect(mocks.sendLeadWelcomeEmail).toHaveBeenCalledTimes(1)
  })

  it("waits until a multi-step form is finished", async () => {
    mocks.resolveLeadSheetForOrganization.mockResolvedValue(partialSteps)
    mocks.createLead.mockResolvedValue({ id: "lead-1", formStatus: "partial" })
    await post({ ...base, status: "partial", externalId: "w2" })
    await settle()
    expect(mocks.sendLeadWelcomeEmail).not.toHaveBeenCalled()
  })
})

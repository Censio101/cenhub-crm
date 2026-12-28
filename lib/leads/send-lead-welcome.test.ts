import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  record: vi.fn(),
  send: vi.fn(),
  mailgun: vi.fn(),
  enabled: vi.fn(),
  settings: vi.fn(),
}))

vi.mock("@/lib/db/lead-notify-deliveries-repository", () => ({
  recordLeadNotifyDelivery: mocks.record,
}))
vi.mock("@/lib/db/organization-email-settings-repository", () => ({
  getOrganizationEmailSettings: async () => null,
}))
vi.mock("@/lib/db/organizations-repository", () => ({
  getOrganizationById: async () => ({ id: "org1", name: "Familien Løkke", logo_url: null }),
}))
vi.mock("@/lib/db/services-repository", () => ({
  resolveOrganizationServices: async () => [
    { id: "vinduespuds", nameDa: "Vinduespuds", nameEn: "Window cleaning" },
  ],
}))
vi.mock("@/lib/email/mailgun", () => ({ sendMailWithMailgunSettings: mocks.send }))
vi.mock("@/lib/email/mailgun-delivery-settings", () => ({
  resolveLeadNotifyMailgunSettings: mocks.mailgun,
}))
vi.mock("@/lib/leads/lead-welcome-settings", () => ({
  isLeadWelcomeEnabled: mocks.enabled,
  loadLeadWelcomeSettings: mocks.settings,
}))

import { DEFAULT_WELCOME_BODY, DEFAULT_WELCOME_SUBJECT } from "@/lib/email/lead-welcome-email"
import { sampleLeadForNotifyPreview } from "@/lib/email/format-new-lead-notify-da"
import { isFormFinished, sendLeadWelcomeEmail } from "@/lib/leads/send-lead-welcome"

const rpc = vi.fn()
const upsert = vi.fn()
const db = { rpc, from: () => ({ upsert }) } as never

const lead = { ...sampleLeadForNotifyPreview(), serviceIds: ["vinduespuds", "unknown-slug"] }
const send = (patch: Partial<typeof lead> = {}, resend = false) =>
  sendLeadWelcomeEmail(db, {
    organizationId: "org1",
    funnelId: "f1",
    funnelName: "Landing page",
    lead: { ...lead, ...patch },
    resend,
  })

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, "error").mockImplementation(() => undefined)
  mocks.enabled.mockResolvedValue(true)
  mocks.settings.mockResolvedValue({
    enabled: true,
    senderName: "Familien Løkke",
    replyTo: "kontakt@loekke.dk",
    subject: DEFAULT_WELCOME_SUBJECT,
    body: DEFAULT_WELCOME_BODY,
    showLogo: true,
    funnelIds: ["f1"],
  })
  mocks.mailgun.mockResolvedValue({ mailFrom: "kontakt@censio.dk", mailFromName: "Censio" })
  mocks.send.mockResolvedValue({ messageId: "m1" })
  rpc.mockResolvedValue({ data: "claimed", error: null })
  upsert.mockResolvedValue({ error: null })
})

describe("sendLeadWelcomeEmail", () => {
  it("claims the lead, then sends in the client's name with replies to the client", async () => {
    expect(await send()).toEqual({ status: "sent" })
    expect(rpc).toHaveBeenCalledWith("claim_lead_welcome_send", {
      p_organization_id: "org1",
      p_lead_id: "preview",
      p_email: "anna@example.dk",
    })
    const [mailgun, mail] = mocks.send.mock.calls[0]
    expect(mailgun).toMatchObject({ mailFrom: "kontakt@censio.dk", mailFromName: '"Familien Løkke"' })
    expect(mail).toMatchObject({
      to: "anna@example.dk",
      subject: "Tak for din henvendelse, Anna",
      replyTo: "kontakt@loekke.dk",
    })
    expect(mail.text).toContain("henvendelse om Vinduespuds.")
    expect(mocks.record).toHaveBeenCalledWith(db, expect.objectContaining({ kind: "lead", status: "sent" }))
  })

  it("does nothing, and logs nothing, while it is switched off", async () => {
    mocks.enabled.mockResolvedValue(false)
    expect(await send()).toEqual({ status: "off" })
    expect(mocks.send).not.toHaveBeenCalled()
    expect(mocks.record).not.toHaveBeenCalled()
  })

  it.each(["already_sent", "recent_email", "not_new"])("does not send when the claim says %s", async (reason) => {
    rpc.mockResolvedValue({ data: reason, error: null })
    expect(await send()).toEqual({ status: "skipped", reason })
    expect(mocks.send).not.toHaveBeenCalled()
    expect(mocks.record).toHaveBeenCalledWith(db, expect.objectContaining({ skipReason: reason }))
  })

  it("skips before claiming when the webhook, address or sender is not ready", async () => {
    for (const email of ["", "not-an-email", "a@b.dk, c@d.dk"]) {
      expect(await send({ email })).toEqual({ status: "skipped", reason: "invalid_email" })
    }
    mocks.mailgun.mockResolvedValue(null)
    expect(await send()).toEqual({ status: "skipped", reason: "mailgun_missing" })
    mocks.settings.mockResolvedValue({ funnelIds: ["other"] })
    expect(await send()).toEqual({ status: "skipped", reason: "funnel_not_selected" })
    expect(rpc).not.toHaveBeenCalled()
    expect(mocks.send).not.toHaveBeenCalled()
  })

  it("never throws, and records a failed send", async () => {
    mocks.send.mockRejectedValue(new Error("Mailgun down"))
    expect(await send()).toEqual({ status: "failed", error: "Mailgun down" })
    expect(mocks.record).toHaveBeenCalledWith(db, expect.objectContaining({ status: "failed" }))
  })

  it("does not send when the claim itself fails", async () => {
    rpc.mockResolvedValue({ data: null, error: new Error("db down") })
    expect((await send()).status).toBe("failed")
    expect(mocks.send).not.toHaveBeenCalled()
  })

  it("Resend skips the claim but still counts as the lead's one email", async () => {
    expect(await send({}, true)).toEqual({ status: "sent" })
    expect(rpc).not.toHaveBeenCalled()
    expect(upsert).toHaveBeenCalledOnce()
  })
})

describe("isFormFinished", () => {
  it("waits for the last step", () => {
    expect(isFormFinished({ formStatus: "partial" }, null)).toBe(false)
    expect(isFormFinished({ formStatus: "complete" }, null)).toBe(true)
    expect(isFormFinished({ formStepsDone: 3 }, 8)).toBe(false)
    expect(isFormFinished({ formStepsDone: 8 }, 8)).toBe(true)
    expect(isFormFinished({}, 8)).toBe(true)
    expect(isFormFinished({}, null)).toBe(true)
  })
})

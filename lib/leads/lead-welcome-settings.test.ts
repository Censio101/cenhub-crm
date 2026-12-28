import { describe, expect, it } from "vitest"

import { DEFAULT_WELCOME_BODY } from "@/lib/email/lead-welcome-email"
import { parseLeadWelcomeInput } from "@/lib/leads/lead-welcome-settings"

const FUNNEL = "4608c446-3c81-4052-a45d-4205e9bc56e5"
const OTHER_CLIENT = "14e7dd12-c5d0-48c0-b0c4-144e0c551d8a"
const input = {
  enabled: true,
  senderName: "Familien Løkke",
  replyTo: "Kontakt@Loekke.dk",
  subject: "Tak",
  body: DEFAULT_WELCOME_BODY,
  showLogo: true,
  funnelIds: [FUNNEL],
}
const parse = (patch: Record<string, unknown> = {}) =>
  parseLeadWelcomeInput({ ...input, ...patch }, [FUNNEL])

describe("parseLeadWelcomeInput", () => {
  it("accepts a finished email and tidies the values", () => {
    expect(parse()).toEqual({ ok: true, settings: { ...input, replyTo: "kontakt@loekke.dk" } })
  })

  it("cannot be switched on without a reply address and a webhook of this client", () => {
    expect(parse({ replyTo: "" })).toEqual({ ok: false, error: "reply_to" })
    expect(parse({ funnelIds: [] })).toEqual({ ok: false, error: "funnels" })
    expect(parse({ funnelIds: [OTHER_CLIENT] })).toEqual({ ok: false, error: "funnels" })
    expect(parse({ enabled: false, replyTo: "", funnelIds: [] }).ok).toBe(true)
  })

  it("refuses a missing subject or text and a broken request", () => {
    expect(parse({ subject: "  " })).toEqual({ ok: false, error: "subject" })
    expect(parse({ body: { type: "doc" } })).toEqual({ ok: false, error: "body" })
    expect(parse({ enabled: "yes" })).toEqual({ ok: false, error: "invalid" })
    expect(parseLeadWelcomeInput(null, [])).toEqual({ ok: false, error: "invalid" })
  })

  it("keeps the sender name out of the email headers", () => {
    const parsed = parse({ senderName: 'Løkke" <x@evil.dk>\r\nBcc: a@b.dk' })
    expect(parsed.ok && parsed.settings.senderName).toBe("Løkke x@evil.dk Bcc: a@b.dk")
  })
})

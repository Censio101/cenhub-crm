import { describe, expect, it } from "vitest"

import { renderFollowUpReminder } from "@/lib/email/follow-up-reminder-email"
import { DEFAULT_LIMITS, HOUR_MS } from "@/lib/follow-up/rules"

const now = Date.parse("2026-12-23T07:00:00Z")
const settings = { siteUrl: "https://www.cenhub.dk", mailFrom: "kontakt@censio.dk" }
const clock = { limits: DEFAULT_LIMITS, countingFrom: null }
const leads = (count: number) =>
  Array.from({ length: count }, (_, i) => ({
    id: String(i),
    fullName: i === 0 ? "Jens <b>Jensen</b>" : `Lead ${i}`,
    status: "new_waiting_call" as const,
    statusChangedAt: new Date(now - (124 - i) * HOUR_MS).toISOString(),
    salesPrice: 1000,
  }))

describe("renderFollowUpReminder", () => {
  it("writes the whole email in Danish, with the overdue link", () => {
    const mail = renderFollowUpReminder(settings, { locale: "da", leads: leads(4), clock, now })
    expect(mail.subject).toBe("4 leads venter på jer")
    expect(mail.text).toContain("Nyt lead, venter på opkald, 5\u00a0d\u00a04\u00a0t")
    expect(mail.text).toContain("https://www.cenhub.dk/leads?overdue=1")
    expect(mail.html).toContain('<html lang="da">')
    expect(mail.html).toContain("Sendt fra Cenhub CRM")
  })

  it("writes the whole email in English and shows at most 10 leads", () => {
    const mail = renderFollowUpReminder(settings, { locale: "en", leads: leads(13), clock, now })
    expect(mail.subject).toBe("13 leads are waiting for you")
    expect(mail.text).toContain("Lead 9:")
    expect(mail.text).not.toContain("Lead 10:")
    expect(mail.text).toContain("and 3 more")
    expect(mail.html).toContain("Sent from Cenhub CRM")
    expect(mail.html).not.toMatch(/Svar til|Sendt fra/)
  })

  it("uses the singular for one lead and escapes names", () => {
    const mail = renderFollowUpReminder(settings, { locale: "da", leads: leads(1), clock, now })
    expect(mail.subject).toBe("1 lead venter på jer")
    expect(mail.html).toContain("Jens &lt;b&gt;Jensen&lt;/b&gt;")
  })
})

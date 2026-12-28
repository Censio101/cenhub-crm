import { describe, expect, it } from "vitest"

import {
  cleanLeadText,
  DEFAULT_WELCOME_BODY,
  DEFAULT_WELCOME_SUBJECT,
  fillWelcomeSubject,
  normalizeWelcomeBody,
  renderWelcomeEmail,
  welcomeLogo,
  welcomeValues,
  type WelcomeNode,
} from "@/lib/email/lead-welcome-email"

const values = (fullName: string, services: string[] = ["Vinduespuds"]) =>
  welcomeValues({ fullName, services, companyName: "Familien Løkke" })

const render = (body: WelcomeNode, v = values("Anna Jensen")) =>
  renderWelcomeEmail({ subject: "Hej", body, values: v, logo: null })

const doc = (...content: unknown[]) => ({ type: "doc", content })
const p = (...content: unknown[]) => ({ type: "paragraph", content })
const t = (text: string, ...marks: unknown[]) => ({ type: "text", text, marks })

describe("default welcome email", () => {
  it("fills in the lead's name, service and the client's name", () => {
    const mail = renderWelcomeEmail({
      subject: DEFAULT_WELCOME_SUBJECT,
      body: DEFAULT_WELCOME_BODY,
      values: values("Anna Jensen"),
      logo: null,
    })
    expect(mail.subject).toBe("Tak for din henvendelse, Anna")
    expect(mail.text).toBe(
      [
        "Hej Anna,",
        "Tak for din henvendelse om Vinduespuds. Vi har modtaget dine oplysninger og kontakter dig hurtigst muligt.",
        "Har du spørgsmål, kan du svare direkte på denne mail.",
        "Med venlig hilsen\nFamilien Løkke",
      ].join("\n\n")
    )
    expect(mail.html).toContain("Med venlig hilsen<br />Familien Løkke")
  })

  it("still reads correctly without a name and a service", () => {
    const mail = renderWelcomeEmail({
      subject: DEFAULT_WELCOME_SUBJECT,
      body: DEFAULT_WELCOME_BODY,
      values: values("", []),
      logo: null,
    })
    expect(mail.subject).toBe("Tak for din henvendelse")
    expect(mail.text).toContain("Hej,\n")
    expect(mail.text).toContain("Tak for din henvendelse. Vi har")
  })

  it("survives being saved unchanged", () => {
    expect(normalizeWelcomeBody(DEFAULT_WELCOME_BODY)).toEqual(DEFAULT_WELCOME_BODY)
  })
})

describe("fields", () => {
  it("cleans up around empty fields, also when they are formatted", () => {
    const empty = values("", [])
    expect(fillWelcomeSubject("Tak, {fornavn}!", empty)).toBe("Tak!")
    expect(fillWelcomeSubject("{fornavn}, tak for din besked", empty)).toBe("tak for din besked")
    expect(fillWelcomeSubject("Hej {FORNAVN} og velkommen", empty)).toBe("Hej og velkommen")
    const body = doc(p(t("Hej "), t("{fornavn}", { type: "bold" }), t(",")), p(t("{service}")), p(t("Slut")))
    expect(render(body as WelcomeNode, empty).text).toBe("Hej,\n\nSlut")
  })

  it("joins several services and never fills fields inside a value", () => {
    expect(values("Anna", ["Vinduespuds", "Fliserens", "Tagrens"]).service).toBe(
      "Vinduespuds, Fliserens og Tagrens"
    )
    expect(fillWelcomeSubject("Hej {navn}", values("{virksomhed}"))).toBe("Hej {virksomhed}")
  })

  it("leaves out names with a web address, but keeps normal names", () => {
    for (const bad of ["Win at spam.com", "https://x.dk", "www.x", "a@b", "Gå til bit.ly/x", "x".repeat(61)]) {
      expect(cleanLeadText(bad)).toBe("")
    }
    for (const good of ["Anna-Marie O'Neil", "J.P. Hansen", "Søren Ærø Jr."]) {
      expect(cleanLeadText(good)).toBe(good)
    }
    expect(cleanLeadText("Anna\r\nBcc: alle")).toBe("Anna Bcc: alle")
  })
})

describe("formats", () => {
  it("renders headings, marks, links and lists in HTML and plain text", () => {
    const body = normalizeWelcomeBody(
      doc(
        { type: "heading", attrs: { level: 1 }, content: [t("Velkommen")] },
        p(t("Fed", { type: "bold" }), t(" og "), t("link", { type: "link", attrs: { href: "https://x.dk/a" } })),
        {
          type: "orderedList",
          content: [
            {
              type: "listItem",
              content: [
                p(t("En")),
                { type: "bulletList", content: [{ type: "listItem", content: [p(t("Under"))] }] },
              ],
            },
            { type: "listItem", content: [p(t("To"))] },
          ],
        }
      )
    )!
    const mail = render(body)
    expect(mail.html).toContain("<strong>Fed</strong>")
    expect(mail.html).toContain('<a href="https://x.dk/a"')
    expect(mail.html).toMatch(/<h2 [^>]*>Velkommen<\/h2>/)
    expect(mail.text).toBe("Velkommen\n\nFed og link (https://x.dk/a)\n\n1. En\n  - Under\n2. To")
  })

  it("removes unknown content and unsafe links, and escapes HTML", () => {
    const body = normalizeWelcomeBody(
      doc(
        { type: "image", attrs: { src: "https://x.dk/t.gif" } },
        p(
          t("<script>alert(1)</script>"),
          t("klik", { type: "link", attrs: { href: "javascript:alert(1)" } }, { type: "strike" })
        )
      )
    )!
    expect(JSON.stringify(body)).not.toMatch(/image|javascript|strike/)
    const { html } = render(body)
    expect(html).toContain("&lt;script&gt;")
    expect(html).not.toContain("<script")
    expect(render(DEFAULT_WELCOME_BODY, values('<b onload="x">')).html).not.toContain("<b onload")
  })

  it("refuses an empty, broken or far too long message", () => {
    expect(normalizeWelcomeBody(doc(p()))).toBeNull()
    expect(normalizeWelcomeBody("<p>Hej</p>")).toBeNull()
    expect(normalizeWelcomeBody(null)).toBeNull()
    expect(normalizeWelcomeBody(doc(p(t("x".repeat(10_001)))))).toBeNull()
  })
})

describe("logo", () => {
  it("uses the client's name in text when the logo is missing or an SVG", () => {
    const org = { name: "Familien Løkke", logo_background: "white" }
    expect(welcomeLogo({ ...org, logo_url: null }).url).toBeNull()
    expect(welcomeLogo({ ...org, logo_url: "https://x.dk/logo.svg" }).url).toBeNull()
    expect(welcomeLogo({ ...org, logo_url: "/logo.png" }).url).toBeNull()
    expect(welcomeLogo({ ...org, logo_url: "https://x.dk/logo.png" }).url).toBe("https://x.dk/logo.png")
  })
})

/**
 * The welcome email a new lead gets. The message is stored as structured content (the editor's
 * JSON), never as HTML: only the formats below are kept, and the HTML is built here. Safe for
 * browser and server, so the admin preview shows exactly what is sent.
 */

import { resolveOrganizationLogoUrl } from "@/lib/organization-logo"

export type WelcomeMark =
  | { type: "bold" | "italic" | "underline" }
  | { type: "link"; attrs: { href: string } }

export type WelcomeNode = {
  type: string
  text?: string
  marks?: WelcomeMark[]
  attrs?: Record<string, unknown>
  content?: WelcomeNode[]
}

export const WELCOME_FIELDS = ["fornavn", "navn", "service", "virksomhed"] as const
export type WelcomeField = (typeof WELCOME_FIELDS)[number]
export type WelcomeValues = Record<WelcomeField, string>

export const WELCOME_SUBJECT_MAX = 200
const MESSAGE_MAX = 10_000
const MAX_DEPTH = 8

export const DEFAULT_WELCOME_SUBJECT = "Tak for din henvendelse, {fornavn}"

const paragraph = (...lines: string[]): WelcomeNode => ({
  type: "paragraph",
  content: lines.flatMap((text, index) => [
    ...(index > 0 ? [{ type: "hardBreak" }] : []),
    { type: "text", text },
  ]),
})

export const DEFAULT_WELCOME_BODY: WelcomeNode = {
  type: "doc",
  content: [
    paragraph("Hej {fornavn},"),
    paragraph(
      "Tak for din henvendelse om {service}. Vi har modtaget dine oplysninger og kontakter dig hurtigst muligt."
    ),
    paragraph("Har du spørgsmål, kan du svare direkte på denne mail."),
    paragraph("Med venlig hilsen", "{virksomhed}"),
  ],
}

const ALLOWED_CHILDREN: Record<string, readonly string[]> = {
  doc: ["paragraph", "heading", "bulletList", "orderedList"],
  bulletList: ["listItem"],
  orderedList: ["listItem"],
  listItem: ["paragraph", "bulletList", "orderedList"],
  paragraph: ["text", "hardBreak"],
  heading: ["text", "hardBreak"],
}

// Control characters never belong in the text, and \u0000 marks an empty field further down.
const CONTROL_CHARS = /[\u0000-\u0008\u000b-\u001f\u007f]/g

/** The link address when it is one we allow in an email, otherwise null. */
export function safeWelcomeHref(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 2000) return null
  try {
    const url = new URL(value.trim())
    return ["http:", "https:", "mailto:", "tel:"].includes(url.protocol) ? url.href : null
  } catch {
    return null
  }
}

function cleanMarks(value: unknown): WelcomeMark[] {
  if (!Array.isArray(value)) return []
  const marks: WelcomeMark[] = []
  for (const mark of value as { type?: unknown; attrs?: { href?: unknown } }[]) {
    if (mark?.type === "bold" || mark?.type === "italic" || mark?.type === "underline") {
      marks.push({ type: mark.type })
    } else if (mark?.type === "link") {
      const href = safeWelcomeHref(mark.attrs?.href)
      if (href) marks.push({ type: "link", attrs: { href } })
    }
  }
  return marks
}

function cleanNode(value: unknown, allowed: readonly string[], depth: number): WelcomeNode | null {
  if (!value || typeof value !== "object" || depth > MAX_DEPTH) return null
  const node = value as { type?: unknown; text?: unknown; marks?: unknown; content?: unknown }
  if (typeof node.type !== "string" || !allowed.includes(node.type)) return null
  if (node.type === "hardBreak") return { type: "hardBreak" }
  if (node.type === "text") {
    const text = typeof node.text === "string" ? node.text.replace(CONTROL_CHARS, "") : ""
    if (!text) return null
    const marks = cleanMarks(node.marks)
    return { type: "text", text, ...(marks.length > 0 ? { marks } : {}) }
  }
  const children = Array.isArray(node.content) ? node.content : []
  const content = children
    .map((child) => cleanNode(child, ALLOWED_CHILDREN[node.type as string] ?? [], depth + 1))
    .filter((child): child is WelcomeNode => child !== null)
  if (content.length === 0 && node.type !== "paragraph") return null
  return {
    type: node.type,
    ...(node.type === "heading" ? { attrs: { level: 2 } } : {}),
    ...(content.length > 0 ? { content } : {}),
  }
}

function textLength(node: WelcomeNode): number {
  return (node.text?.length ?? 0) + (node.content ?? []).reduce((sum, c) => sum + textLength(c), 0)
}

/** Keeps only the approved formats. Null when there is no text left, or far too much of it. */
export function normalizeWelcomeBody(value: unknown): WelcomeNode | null {
  const doc = cleanNode(value, ["doc"], 0)
  if (!doc) return null
  const length = textLength(doc)
  return length === 0 || length > MESSAGE_MAX ? null : doc
}

const WEB_ADDRESS = /:\/\/|www\.|@|[^\s.]{2,}\.\p{L}{2,}/iu

/**
 * Text a stranger typed into a public form. Anything with a web address in it is left out, so
 * the form cannot be used to send links from the client's email.
 */
export function cleanLeadText(value: string | null | undefined, max = 60): string {
  const text = (value ?? "").replace(CONTROL_CHARS, " ").replace(/\s+/g, " ").trim()
  return text.length > max || WEB_ADDRESS.test(text) ? "" : text
}

export function welcomeValues(input: {
  fullName: string | null | undefined
  services: readonly string[]
  companyName: string
}): WelcomeValues {
  const navn = cleanLeadText(input.fullName)
  const services = input.services.filter(Boolean)
  return {
    fornavn: navn.split(" ")[0] ?? "",
    navn,
    service:
      services.length > 1
        ? `${services.slice(0, -1).join(", ")} og ${services[services.length - 1]}`
        : (services[0] ?? ""),
    virksomhed: input.companyName.trim(),
  }
}

type Char = { char: string; marks: readonly WelcomeMark[] }

const EMPTY = "\u0000"
const FIELD_PATTERN = new RegExp(`\\{(${WELCOME_FIELDS.join("|")})\\}`, "gi")

/** What disappears together with an empty field, so the sentence still reads correctly. */
const EMPTY_FIELD_CLEANUP: readonly RegExp[] = [
  // "henvendelse om {service}." becomes "henvendelse."
  /[ \t]+(?:om|vedrørende|angående|about|regarding)[ \t]+\u0000/gi,
  // "henvendelse, {fornavn}" becomes "henvendelse"
  /[ \t]*[,|–-][ \t]*\u0000(?=[ \t]*(?:[.!?]|\n|$))/g,
  // "{fornavn}, tak" becomes "tak"
  /(?<=^|\n)\u0000[ \t]*[,|–:-]?[ \t]*/g,
  // "Hej {fornavn}," becomes "Hej,"
  /[ \t]*\u0000/g,
]

function fillFields(chars: Char[], values: WelcomeValues): Char[] {
  const source = chars.map((c) => c.char).join("")
  let filled: Char[] = []
  let last = 0
  for (const match of source.matchAll(FIELD_PATTERN)) {
    filled.push(...chars.slice(last, match.index))
    const marks = chars[match.index].marks
    const value = values[match[1].toLowerCase() as WelcomeField] || EMPTY
    filled.push(...value.split("").map((char) => ({ char, marks })))
    last = match.index + match[0].length
  }
  filled.push(...chars.slice(last))

  for (const pattern of EMPTY_FIELD_CLEANUP) {
    const drop = new Set<number>()
    for (const match of filled.map((c) => c.char).join("").matchAll(pattern)) {
      for (let i = 0; i < match[0].length; i += 1) drop.add(match.index + i)
    }
    if (drop.size > 0) filled = filled.filter((_, index) => !drop.has(index))
  }
  return filled
}

export function fillWelcomeSubject(template: string, values: WelcomeValues): string {
  const line = template.replace(/\s+/g, " ").trim()
  return fillFields(line.split("").map((char) => ({ char, marks: [] })), values)
    .map((c) => c.char)
    .join("")
    .trim()
    .slice(0, WELCOME_SUBJECT_MAX)
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")
}

type Rendered = { html: string; text: string }

/** The text of one paragraph or heading. Null when it only held fields that turned out empty. */
function renderInline(node: WelcomeNode, values: WelcomeValues): Rendered | null {
  const chars: Char[] = (node.content ?? []).flatMap((child) =>
    (child.type === "hardBreak" ? "\n" : (child.text ?? ""))
      .split("")
      .map((char) => ({ char, marks: child.marks ?? [] }))
  )
  const filled = fillFields(chars, values)
  if (chars.length > 0 && !filled.some((c) => c.char.trim())) return null

  let html = ""
  let text = ""
  for (let start = 0; start < filled.length; ) {
    const { marks } = filled[start]
    let stop = start
    while (stop < filled.length && filled[stop].marks === marks) stop += 1
    const run = filled.slice(start, stop).map((c) => c.char).join("")
    start = stop

    let runHtml = escapeHtml(run).replaceAll("\n", "<br />")
    let runText = run
    for (const mark of marks) {
      if (mark.type === "bold") runHtml = `<strong>${runHtml}</strong>`
      else if (mark.type === "italic") runHtml = `<em>${runHtml}</em>`
      else if (mark.type === "underline") runHtml = `<u>${runHtml}</u>`
      else if (mark.type === "link") {
        const href = safeWelcomeHref(mark.attrs.href)
        if (!href) continue
        runHtml = `<a href="${escapeHtml(href)}" style="color:#1d4ed8;text-decoration:underline;">${runHtml}</a>`
        const address = href.replace(/^(mailto|tel):/, "")
        if (address.replace(/\/$/, "") !== run.trim().replace(/\/$/, "")) {
          runText = `${run} (${address})`
        }
      }
    }
    html += runHtml
    text += runText
  }
  return { html, text }
}

const TEXT_STYLE = "font-size:16px;line-height:1.6;color:#262626;"

function renderList(list: WelcomeNode, values: WelcomeValues, indent: string): Rendered | null {
  const ordered = list.type === "orderedList"
  const items = (list.content ?? []).flatMap((item) => {
    const parts = (item.content ?? []).flatMap((child) => {
      const nested = child.type !== "paragraph"
      const part = nested
        ? renderList(child, values, `${indent}  `)
        : renderInline(child, values)
      return part ? [{ ...part, nested }] : []
    })
    return parts.length > 0 ? [parts] : []
  })
  if (items.length === 0) return null

  const tag = ordered ? "ol" : "ul"
  return {
    html: `<${tag} style="margin:0 0 16px;padding-left:24px;${TEXT_STYLE}">${items
      .map(
        (parts) =>
          `<li style="margin:0 0 6px;">${parts
            .map((part, i) => (part.nested || i === 0 ? part.html : `<br />${part.html}`))
            .join("")}</li>`
      )
      .join("")}</${tag}>`,
    text: items
      .map((parts, index) =>
        parts
          .map((part, i) => {
            if (part.nested) return part.text
            const lead = i > 0 ? "  " : ordered ? `${index + 1}. ` : "- "
            return `${indent}${lead}${part.text}`
          })
          .join("\n")
      )
      .join("\n"),
  }
}

function renderBlock(node: WelcomeNode, values: WelcomeValues): Rendered | null {
  if (node.type === "bulletList" || node.type === "orderedList") return renderList(node, values, "")
  const inline = renderInline(node, values)
  if (!inline) return null
  return node.type === "heading"
    ? {
        html: `<h2 style="margin:0 0 12px;font-size:21px;line-height:1.35;font-weight:600;color:#171717;">${inline.html}</h2>`,
        text: inline.text,
      }
    : {
        html: `<p style="margin:0 0 16px;${TEXT_STYLE}">${inline.html || "&nbsp;"}</p>`,
        text: inline.text,
      }
}

export type WelcomeLogo = { url: string | null; background: string; companyName: string }

/** Gmail and Outlook do not show SVG images, so those clients get their name in text instead. */
export function welcomeLogo(organization: {
  name: string
  logo_url: string | null
  logo_background?: string | null
}): WelcomeLogo {
  const url = resolveOrganizationLogoUrl(organization.logo_url)
  const usable = url !== null && /^https:\/\//i.test(url) && !/\.svg(\?|$)/i.test(url)
  return {
    url: usable ? url : null,
    background: organization.logo_background === "dark" ? "#1a1208" : "#ffffff",
    companyName: organization.name.trim(),
  }
}

function renderLogo(logo: WelcomeLogo): string {
  const name = escapeHtml(logo.companyName)
  const content = logo.url
    ? `<img src="${escapeHtml(logo.url)}" alt="${name}" height="48" style="display:block;height:48px;width:auto;max-width:240px;border:0;" />`
    : `<span style="font-size:20px;font-weight:600;color:${logo.background === "#ffffff" ? "#171717" : "#ffffff"};">${name}</span>`
  return `<tr><td style="padding:24px 32px;background:${logo.background};border-bottom:1px solid #ececec;">${content}</td></tr>`
}

export function renderWelcomeEmail(input: {
  subject: string
  body: WelcomeNode
  values: WelcomeValues
  /** Null leaves the logo out. */
  logo: WelcomeLogo | null
}): { subject: string; html: string; text: string } {
  const subject =
    fillWelcomeSubject(input.subject, input.values) ||
    fillWelcomeSubject(DEFAULT_WELCOME_SUBJECT, input.values)
  const blocks = (input.body.content ?? [])
    .map((node) => renderBlock(node, input.values))
    .filter((block): block is Rendered => block !== null)

  const html = `<!DOCTYPE html>
<html lang="da">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(subject)}</title>
  </head>
  <body style="margin:0;padding:0;background:#f5f5f4;font-family:Segoe UI,Roboto,Helvetica,Arial,sans-serif;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f5f5f4;">
      <tr>
        <td align="center" style="padding:24px 12px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#ffffff;border:1px solid #e7e5e4;border-radius:12px;overflow:hidden;">
            ${input.logo ? renderLogo(input.logo) : ""}
            <tr><td style="padding:32px 32px 16px;text-align:left;">${blocks.map((b) => b.html).join("")}</td></tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`

  return { subject, html, text: blocks.map((b) => b.text).join("\n\n").trim() }
}

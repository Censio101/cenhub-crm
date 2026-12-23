import type { Locale } from "@/lib/i18n/types"

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")
}

export type BrandedMessageInput = {
  subject: string
  preheader: string
  headline: string
  greeting: string
  intro: string
  buttonLabel: string
  actionLink: string
  /** A short list between the text and the button. */
  rows?: readonly { title: string; detail: string }[]
  footer?: string
  /** Language of the frame around the message. Danish unless set. */
  locale?: Locale
  siteUrl: string
  replyTo: string
}

const FRAME_TEXT: Record<Locale, { sentFrom: string; replyTo: string }> = {
  da: { sentFrom: "Sendt fra Cenhub CRM", replyTo: "Svar til" },
  en: { sentFrom: "Sent from Cenhub CRM", replyTo: "Reply to" },
}

export function renderBrandedMessage(input: BrandedMessageInput): { html: string; text: string } {
  const siteUrl = escapeHtml(input.siteUrl)
  const actionLink = escapeHtml(input.actionLink)
  const replyTo = escapeHtml(input.replyTo)
  const siteLabel = escapeHtml(input.siteUrl.replace(/^https?:\/\//, ""))
  const footerHtml = input.footer?.trim()
    ? `<p style="margin:0 0 10px;font-size:13px;line-height:1.6;color:#6b7280;">${escapeHtml(input.footer.trim())}</p>`
    : ""
  const footerText = input.footer?.trim() ? `\n\n${input.footer.trim()}` : ""
  const introHtml = escapeHtml(input.intro).replaceAll("\n", "<br />")
  const locale = input.locale ?? "da"
  const frame = FRAME_TEXT[locale]
  const rows = input.rows ?? []
  const rowsHtml =
    rows.length > 0
      ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 22px;">${rows
          .map(
            (row) =>
              `<tr><td style="padding:10px 0;border-top:1px solid #f0e8df;font-size:15px;line-height:1.4;"><strong style="font-weight:600;">${escapeHtml(row.title)}</strong><br /><span style="font-size:14px;color:#6b7280;">${escapeHtml(row.detail)}</span></td></tr>`
          )
          .join("")}</table>`
      : ""
  const rowsText = rows.length > 0 ? `\n${rows.map((row) => `\n- ${row.title}: ${row.detail}`).join("")}` : ""

  const html = `<!DOCTYPE html>
<html lang="${locale}">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(input.subject)}</title>
  </head>
  <body style="margin:0;padding:0;background:#f6f1eb;font-family:Inter,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#1f1a17;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(input.preheader)}</div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f6f1eb;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#ffffff;border:1px solid #e8e0d8;border-radius:18px;overflow:hidden;">
            <tr>
              <td style="padding:28px 28px 18px;background:linear-gradient(135deg,#e4660c 0%,#c4530a 100%);color:#ffffff;">
                <div style="font-size:13px;font-weight:600;letter-spacing:0.16em;text-transform:uppercase;opacity:0.92;">Cenhub CRM</div>
                <h1 style="margin:10px 0 0;font-size:24px;line-height:1.25;font-weight:600;">${escapeHtml(input.headline)}</h1>
              </td>
            </tr>
            <tr>
              <td style="padding:28px;">
                <p style="margin:0 0 14px;font-size:16px;line-height:1.5;">${escapeHtml(input.greeting)},</p>
                <p style="margin:0 0 22px;font-size:15px;line-height:1.6;color:#4b5563;">${introHtml}</p>${rowsHtml}
                <p style="margin:0 0 24px;">
                  <a href="${actionLink}" style="display:inline-block;background:#e4660c;color:#ffffff;text-decoration:none;font-size:15px;font-weight:600;padding:12px 20px;border-radius:999px;">
                    ${escapeHtml(input.buttonLabel)}
                  </a>
                </p>
                ${footerHtml}
                <p style="margin:0;font-size:12px;line-height:1.6;color:#9ca3af;word-break:break-all;">
                  ${actionLink}
                </p>
              </td>
            </tr>
            <tr>
              <td style="padding:18px 28px 24px;border-top:1px solid #f0e8df;background:#faf8f6;">
                <p style="margin:0;font-size:12px;line-height:1.6;color:#6b7280;">
                  ${frame.sentFrom} · <a href="${siteUrl}" style="color:#e4660c;text-decoration:none;">${siteLabel}</a>
                  · ${frame.replyTo} <a href="mailto:${replyTo}" style="color:#e4660c;text-decoration:none;">${replyTo}</a>
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`

  const text = `${input.greeting},

${input.intro}${rowsText}

${input.buttonLabel}: ${input.actionLink}${footerText}

Cenhub CRM
${input.replyTo}`

  return { html, text }
}

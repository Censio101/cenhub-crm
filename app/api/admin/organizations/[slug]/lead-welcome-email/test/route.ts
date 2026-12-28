import { NextResponse } from "next/server"

import { adminErrorResponse, requireCensioAdmin } from "@/lib/auth/require-censio-admin"
import { getOrganizationEmailSettings } from "@/lib/db/organization-email-settings-repository"
import { getOrganizationBySlug } from "@/lib/db/organizations-repository"
import { resolveOrganizationServices } from "@/lib/db/services-repository"
import { sampleLeadForNotifyPreview } from "@/lib/email/format-new-lead-notify-da"
import { resolveLeadNotifyMailgunSettings } from "@/lib/email/mailgun-delivery-settings"
import { parseLeadWelcomeInput } from "@/lib/leads/lead-welcome-settings"
import { deliverLeadWelcome } from "@/lib/leads/send-lead-welcome"
import { isValidNotifyEmail } from "@/lib/onboarding/notify-emails"
import { createAdminClient } from "@/lib/supabase/admin"

type RouteContext = { params: Promise<{ slug: string }> }

/** Sends the text on the screen, saved or not, to one address. Never touches a real lead. */
export async function POST(request: Request, context: RouteContext) {
  try {
    await requireCensioAdmin()
    const { slug } = await context.params
    const admin = createAdminClient()
    const organization = await getOrganizationBySlug(admin, slug)
    if (!organization) {
      return NextResponse.json({ error: "Organization not found" }, { status: 404 })
    }

    const body = (await request.json().catch(() => null)) as {
      to?: unknown
      settings?: Record<string, unknown>
    } | null
    const to = typeof body?.to === "string" ? body.to.trim().toLowerCase() : ""
    if (!isValidNotifyEmail(to)) return NextResponse.json({ error: "to" }, { status: 400 })
    // A test needs a finished text, not a selected webhook.
    const parsed = parseLeadWelcomeInput({ ...body?.settings, enabled: false }, [])
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 })

    const [mailSettings, services] = await Promise.all([
      getOrganizationEmailSettings(admin, organization.id),
      resolveOrganizationServices(admin, organization.id),
    ])
    const mailgun = await resolveLeadNotifyMailgunSettings(admin, mailSettings)
    if (!mailgun) return NextResponse.json({ error: "mailgun_missing" }, { status: 400 })

    const lead = sampleLeadForNotifyPreview()
    if (services[0]) lead.serviceIds = [services[0].id]
    const sent = await deliverLeadWelcome({
      mailgun,
      organization,
      settings: parsed.settings,
      services,
      lead,
      to,
      subjectPrefix: "[Test] ",
    })
    if (sent.blocked) return NextResponse.json({ error: "outbound_blocked" }, { status: 403 })
    return NextResponse.json({ ok: true })
  } catch (error) {
    return adminErrorResponse(error)
  }
}

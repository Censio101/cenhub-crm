import { NextResponse } from "next/server"

import { getSessionContext } from "@/lib/auth/session-context"
import { isOrganizationProfileComplete } from "@/lib/organization-profile"
import {
  parseLogoStep,
  parseOrganizationLogoBackground,
  resolveOrganizationLogoUrl,
} from "@/lib/organization-logo"
import { parseHvidbjergPartner } from "@/lib/hvidbjerg-partner"
import { parseCplBasis, parseHiddenMetrics } from "@/lib/performance/visible-metrics"
import { isLocale } from "@/lib/i18n"
import type { Locale } from "@/lib/i18n/types"

function preferredLocaleFromProfile(value: string | undefined | null): Locale {
  if (value && isLocale(value)) return value
  return "da"
}

export async function GET() {
  const ctx = await getSessionContext()

  return NextResponse.json({
    userId: ctx.userId,
    email: ctx.email,
    fullName: ctx.fullName,
    avatarUrl: ctx.profile?.avatar_url ?? null,
    preferredLocale: preferredLocaleFromProfile(ctx.profile?.preferred_locale),
    role: ctx.role,
    organization: ctx.organization
      ? {
          id: ctx.organization.id,
          slug: ctx.organization.slug,
          name: ctx.organization.name,
          demoMode: ctx.organization.demo_mode,
          logoUrl: resolveOrganizationLogoUrl(ctx.organization.logo_url),
          logoBackground: parseOrganizationLogoBackground(ctx.organization.logo_background),
          logoPadding: parseLogoStep(ctx.organization.logo_padding),
          logoRadius: parseLogoStep(ctx.organization.logo_radius),
          logoSize: parseLogoStep(ctx.organization.logo_size),
          logoOffsetY: parseLogoStep(ctx.organization.logo_offset_y),
          profileComplete: isOrganizationProfileComplete(ctx.organization),
          dashboardHiddenMetrics: parseHiddenMetrics(ctx.organization.dashboard_hidden_metrics),
          dashboardCplBasis: parseCplBasis(ctx.organization.dashboard_cpl_basis),
        }
      : null,
    isDemoFallback: ctx.isDemoFallback,
    isAdminViewingClient: ctx.isAdminViewingClient,
  })
}

import { NextResponse } from "next/server"

import {
  adminErrorResponse,
  requireCensioAdmin,
} from "@/lib/auth/require-censio-admin"
import {
  getOrganizationBySlug,
  updateOrganizationBySlug,
} from "@/lib/db/organizations-repository"
import {
  HIDEABLE_METRIC_IDS,
  parseCplBasis,
  parseHiddenMetrics,
} from "@/lib/performance/visible-metrics"
import { createAdminClient } from "@/lib/supabase/admin"

type RouteContext = { params: Promise<{ slug: string }> }

/** This client's dashboard KPI settings: hidden metrics and the CPL basis (Censio admin only). */
export async function GET(_request: Request, context: RouteContext) {
  try {
    await requireCensioAdmin()
    const { slug } = await context.params
    const admin = createAdminClient()
    const organization = await getOrganizationBySlug(admin, slug)
    if (!organization) {
      return NextResponse.json({ error: "Organization not found" }, { status: 404 })
    }
    return NextResponse.json({
      hiddenMetrics: parseHiddenMetrics(organization.dashboard_hidden_metrics),
      hideableMetrics: HIDEABLE_METRIC_IDS,
      cplBasis: parseCplBasis(organization.dashboard_cpl_basis),
    })
  } catch (error) {
    return adminErrorResponse(error)
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    await requireCensioAdmin()
    const { slug } = await context.params
    const body = (await request.json()) as { hiddenMetrics?: unknown; cplBasis?: unknown }

    if (body.hiddenMetrics === undefined && body.cplBasis === undefined) {
      return NextResponse.json({ error: "Nothing to update" }, { status: 400 })
    }
    if (
      body.hiddenMetrics !== undefined &&
      (!Array.isArray(body.hiddenMetrics) ||
        body.hiddenMetrics.some(
          (id) =>
            typeof id !== "string" || !(HIDEABLE_METRIC_IDS as readonly string[]).includes(id)
        ))
    ) {
      return NextResponse.json({ error: "invalid_hidden_metrics" }, { status: 400 })
    }
    if (body.cplBasis !== undefined && body.cplBasis !== "leads" && body.cplBasis !== "qualified") {
      return NextResponse.json({ error: "invalid_cpl_basis" }, { status: 400 })
    }

    const admin = createAdminClient()
    const existing = await getOrganizationBySlug(admin, slug)
    if (!existing) {
      return NextResponse.json({ error: "Organization not found" }, { status: 404 })
    }

    const organization = await updateOrganizationBySlug(admin, slug, {
      ...(body.hiddenMetrics !== undefined
        ? { dashboard_hidden_metrics: parseHiddenMetrics(body.hiddenMetrics) }
        : {}),
      ...(body.cplBasis !== undefined ? { dashboard_cpl_basis: parseCplBasis(body.cplBasis) } : {}),
    })

    return NextResponse.json({
      hiddenMetrics: parseHiddenMetrics(organization.dashboard_hidden_metrics),
      cplBasis: parseCplBasis(organization.dashboard_cpl_basis),
    })
  } catch (error) {
    return adminErrorResponse(error)
  }
}

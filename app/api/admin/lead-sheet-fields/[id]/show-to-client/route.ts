import { NextResponse } from "next/server"

import { adminErrorResponse, requireCensioAdmin } from "@/lib/auth/require-censio-admin"
import {
  ColumnSettingsError,
  listClientsUsingField,
  recordLeadSheetChangeForOrganizations,
  showAdminOnlyFieldToClients,
} from "@/lib/db/lead-sheet-repository"
import { createAdminClient } from "@/lib/supabase/admin"

type Ctx = { params: Promise<{ id: string }> }

/** Clients whose sheets use the field, for the confirmation dialog. */
export async function GET(_request: Request, context: Ctx) {
  try {
    await requireCensioAdmin()
    const { id } = await context.params
    const clients = await listClientsUsingField(createAdminClient(), id)
    return NextResponse.json({ clients })
  } catch (error) {
    return adminErrorResponse(error)
  }
}

/** Opens an admin-only field to clients for good. The typed column name must match. */
export async function POST(request: Request, context: Ctx) {
  try {
    await requireCensioAdmin()
    const { id } = await context.params
    const body = (await request.json().catch(() => ({}))) as { confirmLabel?: unknown }

    const supabase = createAdminClient()
    const { data: current, error: currentError } = await supabase
      .from("lead_sheet_custom_fields")
      .select("label")
      .eq("id", id)
      .maybeSingle()
    if (currentError) throw currentError
    if (!current) return NextResponse.json({ error: "Field not found" }, { status: 404 })

    const typed = typeof body.confirmLabel === "string" ? body.confirmLabel.trim() : ""
    if (typed !== String(current.label).trim()) {
      return NextResponse.json(
        { error: "Type the column name exactly to confirm" },
        { status: 400 }
      )
    }

    const { field, affectedOrganizationIds } = await showAdminOnlyFieldToClients(supabase, id)
    await recordLeadSheetChangeForOrganizations(supabase, affectedOrganizationIds)
    return NextResponse.json({ field })
  } catch (error) {
    if (error instanceof ColumnSettingsError) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    return adminErrorResponse(error)
  }
}

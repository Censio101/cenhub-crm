import { NextResponse } from "next/server"

import { adminErrorResponse, requireCensioAdmin } from "@/lib/auth/require-censio-admin"
import {
  ColumnSettingsError,
  deleteLibraryField,
  recordLeadSheetChangeForOrganizations,
  updateLibraryField,
} from "@/lib/db/lead-sheet-repository"
import { normalizeFieldName, standardFieldForName } from "@/lib/lead-sheet/standard-field-names"
import { createAdminClient } from "@/lib/supabase/admin"

type Ctx = { params: Promise<{ id: string }> }

export async function PATCH(request: Request, context: Ctx) {
  try {
    await requireCensioAdmin()
    const { id } = await context.params
    const body = (await request.json()) as {
      label?: string
      options?: string[]
      multiple?: boolean
      adminOnly?: unknown
    }
    if (body.adminOnly !== undefined) {
      return NextResponse.json(
        { error: "Admin only is set when a field is created. Use Show to client to open it." },
        { status: 400 }
      )
    }
    if (body.label === undefined && body.options === undefined && body.multiple === undefined) {
      return NextResponse.json({ error: "Nothing to update" }, { status: 400 })
    }
    if (body.multiple !== undefined && typeof body.multiple !== "boolean") {
      return NextResponse.json({ error: "multiple must be true or false" }, { status: 400 })
    }
    if (body.options !== undefined && !Array.isArray(body.options)) {
      return NextResponse.json({ error: "options must be a list" }, { status: 400 })
    }

    const supabase = createAdminClient()
    if (typeof body.label === "string" && standardFieldForName(body.label)) {
      const { data: current, error: currentError } = await supabase
        .from("lead_sheet_custom_fields")
        .select("label")
        .eq("id", id)
        .maybeSingle()
      if (currentError) throw currentError
      const unchanged =
        typeof current?.label === "string" &&
        normalizeFieldName(current.label) === normalizeFieldName(body.label)
      if (!unchanged) {
        return NextResponse.json(
          {
            error: `"${body.label.trim()}" is a standard column. Add the standard column instead.`,
            code: "standard_field_name",
          },
          { status: 400 }
        )
      }
    }
    const { field, affectedOrganizationIds } = await updateLibraryField(supabase, id, body)
    // Options change what senders may send, so clients get a review reminder.
    if (body.options !== undefined) {
      await recordLeadSheetChangeForOrganizations(supabase, affectedOrganizationIds)
    }
    return NextResponse.json({ field })
  } catch (error) {
    if (error instanceof ColumnSettingsError) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    return adminErrorResponse(error)
  }
}

/** Deletes a custom field everywhere. Built-in fields are not in this table, so they cannot go. */
export async function DELETE(request: Request, context: Ctx) {
  try {
    await requireCensioAdmin()
    const { id } = await context.params
    const supabase = createAdminClient()
    const purgeData = new URL(request.url).searchParams.get("purgeData") === "1"
    const result = await deleteLibraryField(supabase, id, { purgeData })
    await recordLeadSheetChangeForOrganizations(supabase, result.affectedOrganizationIds)
    return NextResponse.json({ ok: true, purgedLeads: result.purgedLeads })
  } catch (error) {
    return adminErrorResponse(error)
  }
}

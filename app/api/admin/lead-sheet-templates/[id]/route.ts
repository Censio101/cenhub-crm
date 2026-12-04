import { NextResponse } from "next/server"

import { adminErrorResponse, requireCensioAdmin } from "@/lib/auth/require-censio-admin"
import {
  ensureNotesColumnOnTemplate,
  ensureQualityColumnOnTemplate,
  getLeadSheetTemplateById,
  listClientsUsingTemplate,
  setTemplateCategoryIds,
} from "@/lib/db/lead-sheet-repository"
import { templateHasNotesLikeColumn } from "@/lib/lead-sheet/ensure-notes-column"
import { isInternalQualityField } from "@/lib/lead-sheet/quality"
import { isValidFormStepsTotal } from "@/lib/lead-sheet/form-steps"
import { createAdminClient } from "@/lib/supabase/admin"

type Ctx = { params: Promise<{ id: string }> }

export async function GET(_request: Request, context: Ctx) {
  try {
    await requireCensioAdmin()
    const { id } = await context.params
    const supabase = createAdminClient()
    const [loaded, clients] = await Promise.all([
      getLeadSheetTemplateById(supabase, id),
      listClientsUsingTemplate(supabase, id),
    ])
    if (!loaded) {
      return NextResponse.json({ error: "Not found" }, { status: 404 })
    }
    const withNotes = templateHasNotesLikeColumn(loaded)
      ? loaded
      : ((await ensureNotesColumnOnTemplate(supabase, id)) ?? loaded)
    const template = withNotes.columns.some(
      (col) =>
        col.kind === "custom" &&
        isInternalQualityField(col.customField.fieldKey, col.customField.label)
    )
      ? withNotes
      : ((await ensureQualityColumnOnTemplate(supabase, id)) ?? withNotes)
    // `usage` lists the clients whose sheet (and webhook payload) this template drives.
    return NextResponse.json({ ...template, usage: { clients } })
  } catch (error) {
    return adminErrorResponse(error)
  }
}

export async function PATCH(request: Request, context: Ctx) {
  try {
    await requireCensioAdmin()
    const { id } = await context.params
    const body = (await request.json()) as {
      name?: string
      description?: string
      isShared?: boolean
      categoryIds?: string[]
      subcategoryIds?: string[]
      /** Partial steps: later calls with the same lead id fill the same row. */
      formPartialSteps?: boolean
      /** Show the Form steps column on the sheet. */
      formStepsColumn?: boolean
      /** Shared step total, or null when each form sends its own step. */
      formStepsTotal?: number | null
    }

    const supabase = createAdminClient()

    const updates: Record<string, unknown> = {}
    if (body.name !== undefined) updates.name = body.name
    if (body.description !== undefined) updates.description = body.description
    if (body.isShared !== undefined) updates.is_shared = body.isShared
    if (body.formPartialSteps !== undefined) {
      updates.form_partial_steps = body.formPartialSteps === true
    }
    if (body.formStepsColumn !== undefined) {
      updates.form_steps_column = body.formStepsColumn === true
    }
    if (body.formStepsTotal !== undefined) {
      if (body.formStepsTotal !== null && !isValidFormStepsTotal(body.formStepsTotal)) {
        return NextResponse.json({ error: "Invalid number of steps" }, { status: 400 })
      }
      updates.form_steps_total = body.formStepsTotal
      // A saved total always means partial steps and the column are both on.
      if (body.formStepsTotal !== null) {
        updates.form_partial_steps = true
        updates.form_steps_column = true
      }
    }

    if (Object.keys(updates).length > 0) {
      const { error } = await supabase.from("lead_sheet_templates").update(updates).eq("id", id)
      if (error) throw error
    }

    if (body.categoryIds !== undefined) {
      await setTemplateCategoryIds(supabase, id, body.categoryIds)
    }

    if (body.subcategoryIds !== undefined) {
      await supabase.from("lead_sheet_template_subcategories").delete().eq("template_id", id)
      if (body.subcategoryIds.length > 0) {
        const { error } = await supabase.from("lead_sheet_template_subcategories").insert(
          body.subcategoryIds.map((subcategory_id) => ({
            template_id: id,
            subcategory_id,
          }))
        )
        if (error) throw error
      }
    }

    const template = await getLeadSheetTemplateById(supabase, id)
    if (!template) {
      return NextResponse.json({ error: "Not found" }, { status: 404 })
    }
    return NextResponse.json(template)
  } catch (error) {
    return adminErrorResponse(error)
  }
}

export async function DELETE(_request: Request, context: Ctx) {
  try {
    await requireCensioAdmin()
    const { id } = await context.params
    const supabase = createAdminClient()

    const { data: row } = await supabase
      .from("lead_sheet_templates")
      .select("is_system_default")
      .eq("id", id)
      .maybeSingle()

    if (row?.is_system_default) {
      return NextResponse.json({ error: "Cannot delete default template" }, { status: 400 })
    }

    const { error } = await supabase.from("lead_sheet_templates").delete().eq("id", id)
    if (error) throw error
    return NextResponse.json({ ok: true })
  } catch (error) {
    return adminErrorResponse(error)
  }
}

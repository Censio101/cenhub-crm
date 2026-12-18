import { NextResponse } from "next/server"

import { adminErrorResponse, requireCensioAdmin } from "@/lib/auth/require-censio-admin"
import {
  ColumnSettingsError,
  createLibraryField,
  getLibraryCustomFieldByKey,
  listLibraryFields,
} from "@/lib/db/lead-sheet-repository"
import { FieldKeyError } from "@/lib/lead-sheet/field-key"
import { standardFieldForName } from "@/lib/lead-sheet/standard-field-names"
import { isCustomFieldType } from "@/lib/lead-sheet/types"
import { createAdminClient } from "@/lib/supabase/admin"

export async function GET(request: Request) {
  try {
    await requireCensioAdmin()
    const admin = createAdminClient()
    const key = new URL(request.url).searchParams.get("key")?.trim()
    if (key) {
      const field = await getLibraryCustomFieldByKey(admin, key)
      if (!field) {
        return NextResponse.json({ error: "Field not found" }, { status: 404 })
      }
      return NextResponse.json({ field })
    }
    const fields = await listLibraryFields(admin)
    return NextResponse.json({ fields })
  } catch (error) {
    return adminErrorResponse(error)
  }
}

export async function POST(request: Request) {
  try {
    await requireCensioAdmin()
    const body = (await request.json()) as {
      label?: string
      fieldType?: string
      config?: Record<string, unknown>
      fieldKey?: string
      adminOnly?: unknown
    }

    if (!body.label?.trim() || !body.fieldType || !isCustomFieldType(body.fieldType)) {
      return NextResponse.json({ error: "Invalid field" }, { status: 400 })
    }
    if (body.adminOnly !== undefined && typeof body.adminOnly !== "boolean") {
      return NextResponse.json({ error: "adminOnly must be true or false" }, { status: 400 })
    }

    const standardKey = standardFieldForName(body.label)
    if (standardKey) {
      return NextResponse.json(
        {
          error: `"${body.label.trim()}" is a standard column. Add the standard column instead.`,
          code: "standard_field_name",
          builtinKey: standardKey,
        },
        { status: 400 }
      )
    }

    const field = await createLibraryField(createAdminClient(), {
      label: body.label,
      fieldType: body.fieldType,
      config: body.config,
      fieldKey: body.fieldKey,
      adminOnly: body.adminOnly === true,
    })
    return NextResponse.json({ field })
  } catch (error) {
    if (error instanceof FieldKeyError) {
      return NextResponse.json(
        {
          error: error.message,
          code: error.code === "taken" ? "field_key_taken" : "field_key_invalid",
        },
        { status: error.code === "taken" ? 409 : 400 }
      )
    }
    if (error instanceof ColumnSettingsError) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    return adminErrorResponse(error)
  }
}

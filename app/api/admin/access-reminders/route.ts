import { NextResponse } from "next/server"

import {
  loadAccessReminderSettings,
  saveAccessReminderSettings,
  validateAccessReminderDayCounts,
} from "@/lib/admin/access-reminder-settings"
import { adminErrorResponse, requireCensioAdmin } from "@/lib/auth/require-censio-admin"
import { createAdminClient } from "@/lib/supabase/admin"

export async function GET() {
  try {
    await requireCensioAdmin()
    const admin = createAdminClient()
    const settings = await loadAccessReminderSettings(admin)
    return NextResponse.json({ settings })
  } catch (error) {
    return adminErrorResponse(error)
  }
}

export async function PUT(request: Request) {
  try {
    await requireCensioAdmin()
    const body = (await request.json()) as {
      enabled?: unknown
      loginReminderDays?: unknown
      inviteReminderDays?: unknown
      inviteLifetimeDays?: unknown
    }

    const patch: {
      enabled?: boolean
      loginReminderDays?: number
      inviteReminderDays?: number
      inviteLifetimeDays?: number
    } = {}

    if (body.enabled !== undefined) {
      if (typeof body.enabled !== "boolean") {
        return NextResponse.json({ error: "enabled must be a boolean" }, { status: 400 })
      }
      patch.enabled = body.enabled
    }

    for (const [key, field] of [
      ["loginReminderDays", body.loginReminderDays],
      ["inviteReminderDays", body.inviteReminderDays],
      ["inviteLifetimeDays", body.inviteLifetimeDays],
    ] as const) {
      if (field === undefined) continue
      if (typeof field !== "number" || !Number.isInteger(field)) {
        return NextResponse.json({ error: `${key} must be an integer` }, { status: 400 })
      }
      patch[key] = field
    }

    const admin = createAdminClient()
    const current = await loadAccessReminderSettings(admin)
    const merged = {
      loginReminderDays: patch.loginReminderDays ?? current.loginReminderDays,
      inviteReminderDays: patch.inviteReminderDays ?? current.inviteReminderDays,
      inviteLifetimeDays: patch.inviteLifetimeDays ?? current.inviteLifetimeDays,
    }
    const validationError = validateAccessReminderDayCounts(merged)
    if (validationError) {
      return NextResponse.json({ error: validationError }, { status: 400 })
    }

    const settings = await saveAccessReminderSettings(admin, patch)
    return NextResponse.json({ settings })
  } catch (error) {
    if (error instanceof Error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    return adminErrorResponse(error)
  }
}
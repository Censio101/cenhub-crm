import { NextResponse } from "next/server"

import { runAccessReminders } from "@/lib/auth/run-access-reminders"
import { isCronAuthorized } from "@/lib/meta/cron-auth"
import { createAdminClient } from "@/lib/supabase/admin"

export async function GET(request: Request) {
  if (!process.env.CRON_SECRET) {
    return NextResponse.json({ error: "CRON_SECRET is not configured." }, { status: 503 })
  }

  if (!isCronAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  try {
    const admin = createAdminClient()
    const result = await runAccessReminders(admin)
    return NextResponse.json({ success: true, ...result })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Access reminders failed." },
      { status: 500 }
    )
  }
}

export const POST = GET

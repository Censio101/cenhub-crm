import { NextResponse } from "next/server"

import { runFollowUpReminders } from "@/lib/follow-up/run-reminders"
import { isCronAuthorized } from "@/lib/meta/cron-auth"
import { createAdminClient } from "@/lib/supabase/admin"

/** Hourly. Each client is handled at its own time, on Danish workdays. */
export async function GET(request: Request) {
  if (!process.env.CRON_SECRET) {
    return NextResponse.json({ error: "CRON_SECRET is not configured." }, { status: 503 })
  }
  if (!isCronAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  try {
    const result = await runFollowUpReminders(createAdminClient())
    return NextResponse.json({ success: true, ...result })
  } catch (error) {
    console.error("follow-up-reminders cron failed:", error)
    return NextResponse.json({ error: "Follow-up reminders failed" }, { status: 500 })
  }
}

import { NextResponse } from "next/server"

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
    const { data, error } = await admin.rpc("purge_access_events", { retention_days: 90 })
    if (error) throw error
    return NextResponse.json({ success: true, accessEvents: data })
  } catch (error) {
    console.error("purge-access-events cron failed:", error)
    return NextResponse.json({ error: "Purge failed" }, { status: 500 })
  }
}

import { NextResponse } from "next/server"

import { recordAccessLogout } from "@/lib/admin/access-log-store"

export async function POST() {
  const result = await recordAccessLogout()
  return NextResponse.json(result)
}

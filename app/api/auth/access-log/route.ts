import { NextResponse } from "next/server"

import { recordAccessLogin } from "@/lib/admin/access-log-store"

export async function POST() {
  const result = await recordAccessLogin()
  return NextResponse.json(result)
}

import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { FollowUpBoard } from "@/components/follow-up/FollowUpBoard"
import { getSessionContext } from "@/lib/auth/session-context"
import { clientFollowUp } from "@/lib/follow-up/settings"
import { loadFollowUpSettings } from "@/lib/follow-up/settings-store"
import { createAdminClient } from "@/lib/supabase/admin"

export const metadata: Metadata = {
  title: "Opfølgning – Censio",
}

export default async function FollowUpPage() {
  const session = await getSessionContext()
  // A Censio admin can have a different client open in each tab, which only the browser knows.
  // The page's own request checks the switch for them.
  if (session.role !== "censio_admin") {
    if (!session.organization) notFound()
    const settings = await loadFollowUpSettings(createAdminClient(), session.organization.id)
    if (!clientFollowUp(settings)?.showPage) notFound()
  }
  return <FollowUpBoard />
}

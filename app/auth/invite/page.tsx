import type { Metadata } from "next"
import { connection } from "next/server"

import { GuestAuthPageFrame } from "@/components/auth/GuestAuthPageFrame"
import { InviteAcceptForm } from "@/components/auth/InviteAcceptForm"

export const metadata: Metadata = {
  title: "Acceptér invitation – Cenhub CRM",
}

export default async function InvitePage() {
  // Render per request, so the real form is in the first HTML and no placeholder is needed.
  await connection()

  return (
    <GuestAuthPageFrame subtitleKey="inviteAcceptTitle">
      <InviteAcceptForm />
    </GuestAuthPageFrame>
  )
}

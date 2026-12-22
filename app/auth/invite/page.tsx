import type { Metadata } from "next"
import { Suspense } from "react"

import { authCardClass } from "@/components/auth/auth-styles"
import { GuestAuthPageFrame } from "@/components/auth/GuestAuthPageFrame"
import { InviteAcceptForm } from "@/components/auth/InviteAcceptForm"
import { cn } from "cn"

export const metadata: Metadata = {
  title: "Acceptér invitation – Cenhub CRM",
}

export default function InvitePage() {
  return (
    <GuestAuthPageFrame subtitleKey="inviteAcceptTitle">
      <Suspense
        fallback={<div className={cn(authCardClass, "h-48 animate-pulse")} aria-hidden="true" />}
      >
        <InviteAcceptForm />
      </Suspense>
    </GuestAuthPageFrame>
  )
}

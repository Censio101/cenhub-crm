import type { Metadata } from "next"

import { GuestAuthPageFrame } from "@/components/auth/GuestAuthPageFrame"
import { SetupPasswordForm } from "@/components/auth/SetupPasswordForm"

export const metadata: Metadata = {
  title: "Opret adgangskode – Cenhub CRM",
}

export default function SetupPasswordPage() {
  return (
    <GuestAuthPageFrame subtitleKey="setupPasswordTitle">
      <SetupPasswordForm />
    </GuestAuthPageFrame>
  )
}

import type { Metadata } from "next"
import { Suspense } from "react"

import { GuestAuthPageFrame } from "@/components/auth/GuestAuthPageFrame"
import { LoginForm } from "@/components/auth/LoginForm"
import { LoginFormSkeleton } from "@/components/auth/LoginFormSkeleton"

export const metadata: Metadata = {
  title: "Log ind – Cenhub CRM",
}

export default function LoginPage() {
  return (
    <GuestAuthPageFrame>
      <Suspense fallback={<LoginFormSkeleton />}>
        <LoginForm />
      </Suspense>
    </GuestAuthPageFrame>
  )
}

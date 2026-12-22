import type { Metadata } from "next"
import { connection } from "next/server"

import { GuestAuthPageFrame } from "@/components/auth/GuestAuthPageFrame"
import { LoginForm } from "@/components/auth/LoginForm"

export const metadata: Metadata = {
  title: "Log ind – Cenhub CRM",
}

export default async function LoginPage() {
  // Render per request, so the real form is in the first HTML and no placeholder is needed.
  await connection()

  return (
    <GuestAuthPageFrame>
      <LoginForm />
    </GuestAuthPageFrame>
  )
}

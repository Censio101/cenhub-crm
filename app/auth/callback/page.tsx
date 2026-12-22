"use client"

import { useRouter, useSearchParams } from "next/navigation"
import { Suspense, useEffect } from "react"

import { authCardClass } from "@/components/auth/auth-styles"
import { GuestAuthPageFrame } from "@/components/auth/GuestAuthPageFrame"
import { safeNextPath } from "@/lib/auth/safe-next-path"
import { createClient, isBrowserSupabaseConfigured } from "@/lib/supabase/client"
import { cn } from "cn"

function AuthCallbackHandler() {
  const router = useRouter()
  const searchParams = useSearchParams()

  useEffect(() => {
    let active = true

    async function completeAuth() {
      if (!isBrowserSupabaseConfigured()) {
        router.replace("/login?error=auth_callback")
        return
      }

      const next = safeNextPath(searchParams.get("next"), "/auth/setup-password")
      const queryError = searchParams.get("error")
      const queryErrorCode = searchParams.get("error_code")
      const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ""))
      const hashError = hashParams.get("error")
      const hashErrorCode = hashParams.get("error_code")

      if (queryError || queryErrorCode || hashError || hashErrorCode) {
        router.replace(
          `/login?error=${encodeURIComponent(hashErrorCode ?? queryErrorCode ?? hashError ?? queryError ?? "auth_callback")}`
        )
        return
      }

      const supabase = createClient()
      const code = searchParams.get("code")

      if (code) {
        const { error } = await supabase.auth.exchangeCodeForSession(code)
        if (!active) return
        if (error) {
          router.replace("/login?error=auth_callback")
          return
        }
        router.replace(next)
        return
      }

      const accessToken = hashParams.get("access_token")
      const refreshToken = hashParams.get("refresh_token")
      if (accessToken && refreshToken) {
        const { error } = await supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        })
        if (!active) return
        if (error) {
          router.replace("/login?error=auth_callback")
          return
        }
        router.replace(next)
        return
      }

      router.replace("/login?error=missing_code")
    }

    void completeAuth()

    return () => {
      active = false
    }
  }, [router, searchParams])

  return null
}

export default function AuthCallbackPage() {
  return (
    <GuestAuthPageFrame subtitleKey="authCallbackWorking">
      <div className={cn(authCardClass, "flex justify-center py-10")}>
        <div
          className="size-8 animate-spin rounded-full border-2 border-[#E4660C] border-t-transparent"
          aria-hidden="true"
        />
      </div>
      <Suspense fallback={null}>
        <AuthCallbackHandler />
      </Suspense>
    </GuestAuthPageFrame>
  )
}

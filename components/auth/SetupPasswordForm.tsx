"use client"

import { useRouter } from "next/navigation"
import { FormEvent, useCallback, useEffect, useState } from "react"

import { authCardClass, authPrimaryButtonClass } from "@/components/auth/auth-styles"
import {
  getMatchingPasswordState,
  MatchingPasswordFields,
} from "@/components/auth/MatchingPasswordFields"
import { useLanguage } from "@/components/i18n/LanguageProvider"
import { FormNotice } from "@/components/ui/form-notice"
import { isPasswordSetupComplete } from "@/lib/auth/password-setup"
import { useSupabaseSession } from "@/lib/auth/use-supabase-session"
import {
  createClient,
  isBrowserSupabaseConfigured,
} from "@/lib/supabase/client"
import { cn } from "cn"

export function SetupPasswordForm() {
  const router = useRouter()
  const { t } = useLanguage()
  const { configured, isAuthenticated, loading, user } = useSupabaseSession()
  const [password, setPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const dismissError = useCallback(() => setError(null), [])
  const { isValid } = getMatchingPasswordState(password, confirmPassword)

  useEffect(() => {
    if (loading || !configured) return

    if (!isAuthenticated) {
      const timeout = window.setTimeout(() => {
        router.replace("/login?error=invite_session")
      }, 1500)
      return () => window.clearTimeout(timeout)
    }
  }, [configured, isAuthenticated, loading, router])

  useEffect(() => {
    if (loading || !configured || !isAuthenticated || !user) return

    void (async () => {
      const supabase = createClient()
      const { data } = await supabase.auth.getUser()
      const freshUser = data.user ?? user
      if (!isPasswordSetupComplete(freshUser)) return

      const meResponse = await fetch("/api/auth/me", { cache: "no-store" })
      const me = meResponse.ok
        ? ((await meResponse.json()) as { role?: string | null })
        : null
      router.replace("/")
    })()
  }, [configured, isAuthenticated, loading, router, user])

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError(null)

    if (!isValid) {
      if (password.length < 8) {
        setError(t("passwordTooShort"))
      } else {
        setError(t("passwordMismatch"))
      }
      return
    }

    if (!configured || !isBrowserSupabaseConfigured()) {
      setError(t("adminPasswordUnavailable"))
      return
    }

    setSubmitting(true)

    const supabase = createClient()
    const { error: updateError } = await supabase.auth.updateUser({
      password,
      data: { password_setup_complete: true },
    })

    if (updateError) {
      setSubmitting(false)
      setError(updateError.message)
      return
    }

    await supabase.auth.signOut()
    router.replace("/login?message=account_ready")
  }

  if (loading) {
    return <div className={cn(authCardClass, "h-72 animate-pulse")} aria-hidden="true" />
  }

  return (
    <form className={cn(authCardClass, "grid gap-5")} onSubmit={handleSubmit}>
      {error ? (
        <FormNotice appearance="dark" message={error} tone="error" onDismiss={dismissError} />
      ) : null}

      <MatchingPasswordFields
        password={password}
        confirmPassword={confirmPassword}
        onPasswordChange={setPassword}
        onConfirmPasswordChange={setConfirmPassword}
        disabled={submitting}
        appearance="dark"
      />

      <button
        type="submit"
        className={authPrimaryButtonClass}
        disabled={submitting || !isValid}
      >
        {submitting ? t("setupPasswordSubmitting") : t("setupPasswordSubmit")}
      </button>
    </form>
  )
}

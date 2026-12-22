"use client"

import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { FormEvent, useCallback, useEffect, useState } from "react"
import { EyeIcon, EyeOffIcon, Loader2Icon } from "lucide-react"

import { useLanguage } from "@/components/i18n/LanguageProvider"
import { useAutoDismiss } from "@/hooks/useAutoDismiss"
import { useSession } from "@/components/session/SessionProvider"
import { useSupabaseSession } from "@/lib/auth/use-supabase-session"
import {
  createClient,
  isBrowserSupabaseConfigured,
} from "@/lib/supabase/client"
import { FormNotice } from "@/components/ui/form-notice"
import { safeNextPath } from "@/lib/auth/safe-next-path"
import { cn } from "cn"

const fieldClass =
  "h-11 w-full min-w-0 rounded-xl border border-white/15 bg-black/25 px-3 text-base text-white outline-none placeholder:text-white/35 focus:border-[#E4660C]/80 focus:ring-1 focus:ring-[#E4660C]/50"

const formCardClass =
  "rounded-[22px] border border-white/10 bg-[#1a1614]/85 px-4 py-7 shadow-[0_24px_60px_rgba(0,0,0,0.45)] backdrop-blur-md sm:px-6"

function safeLoginNextPath(raw: string | null): string {
  return safeNextPath(raw, "/")
}

export function LoginForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { t } = useLanguage()
  const { configured, isAuthenticated, loading } = useSupabaseSession()
  const { reload } = useSession()
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [passwordVisible, setPasswordVisible] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [loginProgress, setLoginProgress] = useState<
    null | "signIn" | "session" | "redirect"
  >(null)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const loginBusy = submitting || loginProgress !== null

  const dismissMessage = useCallback(() => setMessage(null), [])
  const dismissError = useCallback(() => setError(null), [])

  useAutoDismiss(message, dismissMessage)
  useAutoDismiss(error, dismissError, 6000)

  // Already signed in (e.g. bookmarked /login): redirect without blocking on /api/auth/me.
  useEffect(() => {
    if (loading || !isAuthenticated || loginProgress !== null) return
    const next = safeLoginNextPath(searchParams.get("next"))
    router.replace(next)
    router.refresh()
  }, [isAuthenticated, loading, loginProgress, router, searchParams])

  // Notices arrive as `?error=` / `?message=` after auth redirects. Each one is shown once
  // (adjusted while rendering), then the query is removed from the address bar.
  const callbackError = searchParams.get("error")
  const successMessage = searchParams.get("message")
  const queryNoticeKey = `${callbackError ?? ""}|${successMessage ?? ""}`
  const [shownNoticeKey, setShownNoticeKey] = useState("|")
  if (queryNoticeKey !== "|" && queryNoticeKey !== shownNoticeKey) {
    setShownNoticeKey(queryNoticeKey)
    if (successMessage === "account_ready") {
      setMessage(t("loginAccountReady"))
      setError(null)
    } else if (callbackError === "auth_callback" || callbackError === "access_denied") {
      setError(t("loginCallbackError"))
    } else if (callbackError === "otp_expired") {
      setError(t("loginInviteExpired"))
    } else if (callbackError === "missing_code") {
      setError(t("loginInvalidLink"))
    } else if (callbackError === "invite_session") {
      setError(t("loginInviteSessionError"))
    }
  }

  useEffect(() => {
    if (!callbackError && !successMessage) return
    window.history.replaceState(null, "", "/login")
  }, [callbackError, successMessage])

  async function handlePasswordLogin(event: FormEvent) {
    event.preventDefault()
    if (!configured || loginBusy) return

    setSubmitting(true)
    setLoginProgress("signIn")
    setError(null)
    setMessage(null)

    const supabase = createClient()

    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      })

      if (signInError) {
        setError(
          signInError.message.toLowerCase().includes("email logins are disabled")
            ? t("loginEmailDisabled")
            : t("loginWrongCredentials")
        )
        setSubmitting(false)
        setLoginProgress(null)
        return
      }

      setLoginProgress("session")

      // Load CRM session from /api/auth/me before navigation (client org + header branding).
      // Do not call admin-only active-organization clear here — that 403s for client users and raced ahead of reload.
      try {
        await reload({ silent: false })
        await supabase.auth.updateUser({ data: { password_setup_complete: true } })
      } catch {
        // Non-fatal after successful sign-in; redirect anyway.
      }

      const next = safeLoginNextPath(searchParams.get("next"))
      setLoginProgress("redirect")
      router.replace(next)
      router.refresh()
      // Stay in "busy" until this page unmounts — avoids the submit button flashing back.
    } catch {
      setError(t("loginWrongCredentials"))
      setSubmitting(false)
      setLoginProgress(null)
    }
  }

  const loginProgressMessage =
    loginProgress === "signIn"
      ? t("loginSubmitting")
      : loginProgress === "session"
        ? t("loginPreparingSession")
        : loginProgress === "redirect"
          ? t("loginRedirecting")
          : null

  async function handleMagicLink() {
    if (!configured || !email.trim()) {
      setError(t("loginEmailRequired"))
      return
    }

    setSubmitting(true)
    setError(null)
    setMessage(null)

    try {
      const response = await fetch("/api/auth/magic-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), type: "magiclink" }),
      })
      const data = (await response.json()) as { error?: string }
      if (!response.ok) throw new Error(data.error ?? t("loginMagicLinkError"))

      setMessage(t("loginMagicLinkSent"))
    } catch (magicLinkError) {
      setError(
        magicLinkError instanceof Error ? magicLinkError.message : t("loginMagicLinkError")
      )
    } finally {
      setSubmitting(false)
    }
  }

  async function handleForgotPassword() {
    if (!configured || !email.trim()) {
      setError(t("loginEmailRequired"))
      return
    }

    setSubmitting(true)
    setError(null)
    setMessage(null)

    try {
      const response = await fetch("/api/auth/magic-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), type: "recovery" }),
      })
      const data = (await response.json()) as { error?: string }
      if (!response.ok) throw new Error(data.error ?? t("loginResetError"))

      setMessage(t("loginResetSent"))
    } catch (resetError) {
      setError(resetError instanceof Error ? resetError.message : t("loginResetError"))
    } finally {
      setSubmitting(false)
    }
  }

  if (!isBrowserSupabaseConfigured()) {
    return (
      <div className={formCardClass}>
        <p className="text-sm text-white/75">{t("loginSupabaseMissingTitle")}</p>
        <p className="mt-2 text-sm text-white/60">{t("loginSupabaseMissingDescription")}</p>
        <Link
          href="/"
          className="mt-5 inline-flex h-11 w-full items-center justify-center rounded-xl bg-[#E4660C] text-sm font-medium text-white hover:bg-[#f07820]"
        >
          {t("loginGoToDashboard")}
        </Link>
      </div>
    )
  }

  return (
    <form
      className={formCardClass}
      method="post"
      action="/login"
      onSubmit={handlePasswordLogin}
    >
      <label htmlFor="login-email" className="grid gap-1.5">
        <span className="text-sm text-white/75">{t("email")}</span>
        <input
          id="login-email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="username email"
          spellCheck={false}
          required
          value={email}
          onChange={(event) => {
            setEmail(event.target.value)
            setError(null)
          }}
          className={fieldClass}
          placeholder={t("loginEmailPlaceholder")}
          disabled={loginBusy || loading}
        />
      </label>
      <label htmlFor="login-password" className="mt-4 grid gap-1.5">
        <span className="text-sm text-white/75">{t("password")}</span>
        <span className="relative block">
          <input
            id="login-password"
            name="password"
            type={passwordVisible ? "text" : "password"}
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => {
              setPassword(event.target.value)
              setError(null)
            }}
            className={cn(fieldClass, "pr-11")}
            disabled={loginBusy || loading}
          />
          <button
            type="button"
            className="absolute top-1/2 right-2 inline-flex size-8 -translate-y-1/2 items-center justify-center rounded-lg text-white/60 hover:text-white disabled:pointer-events-none disabled:opacity-50"
            disabled={loginBusy || loading}
            aria-label={passwordVisible ? t("portalPasswordHide") : t("portalPasswordShow")}
            aria-pressed={passwordVisible}
            onClick={() => setPasswordVisible((current) => !current)}
          >
            {passwordVisible ? (
              <EyeOffIcon className="size-4" aria-hidden="true" />
            ) : (
              <EyeIcon className="size-4" aria-hidden="true" />
            )}
          </button>
        </span>
      </label>

      {error && !loginBusy ? (
        <div className="mt-4">
          <FormNotice message={error} tone="error" onDismiss={dismissError} />
        </div>
      ) : null}
      {message ? (
        <div className="mt-4">
          <FormNotice message={message} tone="success" onDismiss={dismissMessage} />
        </div>
      ) : null}

      <button
        type="submit"
        className="mt-5 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#E4660C] text-sm font-medium text-white hover:bg-[#f07820] disabled:opacity-60"
        disabled={loginBusy || loading}
        aria-busy={loginBusy}
      >
        {loginBusy ? (
          <>
            <Loader2Icon className="size-4 animate-spin" aria-hidden="true" />
            {loginProgressMessage ?? t("loginSubmitting")}
          </>
        ) : (
          t("loginSubmit")
        )}
      </button>
      <button
        type="button"
        className="mt-3 inline-flex h-11 w-full items-center justify-center rounded-xl border border-white/15 bg-transparent text-sm text-white/80 hover:bg-white/5 hover:text-white disabled:opacity-60"
        disabled={loginBusy || loading}
        onClick={() => {
          void handleMagicLink()
        }}
      >
        {t("loginSendMagicLink")}
      </button>
      <p className="mt-4 text-center">
        <button
          type="button"
          className="text-sm text-white/65 underline-offset-4 hover:text-white hover:underline disabled:opacity-60"
          disabled={loginBusy || loading}
          onClick={() => {
            void handleForgotPassword()
          }}
        >
          {t("loginForgotPassword")}
        </button>
      </p>
    </form>
  )
}

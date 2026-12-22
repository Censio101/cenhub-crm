"use client"

import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { FormEvent, useCallback, useEffect, useState } from "react"
import { EyeIcon, EyeOffIcon, Loader2Icon } from "lucide-react"

import {
  authCardClass,
  authFieldClass,
  authFocusRing,
  authPrimaryButtonClass,
  authSecondaryButtonClass,
} from "@/components/auth/auth-styles"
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
  // The session check on page load takes a moment. Do not dim the buttons for it.
  const undimmed = loading && !loginBusy && "disabled:opacity-100!"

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
      setError(t("loginResetEmailRequired"))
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
      <div className={authCardClass}>
        <p className="text-sm text-white/75">{t("loginSupabaseMissingTitle")}</p>
        <p className="mt-2 text-sm text-white/60">{t("loginSupabaseMissingDescription")}</p>
        <Link
          href="/"
          className={cn(authPrimaryButtonClass, "mt-5")}
        >
          {t("loginGoToDashboard")}
        </Link>
      </div>
    )
  }

  return (
    <form
      className={authCardClass}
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
          className={authFieldClass}
          placeholder={t("loginEmailPlaceholder")}
          disabled={loginBusy || loading}
        />
      </label>
      {/* The reset button comes after the field in the DOM, so Tab goes email, password, then reset. */}
      <div className="relative mt-4 grid gap-1.5">
        <label htmlFor="login-password" className="justify-self-start text-sm text-white/75">
          {t("password")}
        </label>
        <div className="relative">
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
            className={cn(authFieldClass, "pr-11")}
            disabled={loginBusy || loading}
          />
          <button
            type="button"
            className={cn(
              "absolute top-1/2 right-2 inline-flex size-8 -translate-y-1/2 items-center justify-center rounded-lg text-white/60 hover:text-white disabled:pointer-events-none disabled:opacity-50",
              authFocusRing,
              undimmed
            )}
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
        </div>
        <button
          type="button"
          className={cn(
            "absolute top-0 right-0 rounded text-sm text-white/65 underline-offset-4 hover:text-white hover:underline disabled:opacity-60",
            authFocusRing,
            undimmed
          )}
          disabled={loginBusy || loading}
          onClick={() => {
            void handleForgotPassword()
          }}
        >
          {t("loginForgotPassword")}
        </button>
      </div>

      {error && !loginBusy ? (
        <div className="mt-4">
          <FormNotice appearance="dark" message={error} tone="error" onDismiss={dismissError} />
        </div>
      ) : null}
      {message ? (
        <div className="mt-4">
          <FormNotice
            appearance="dark"
            message={message}
            tone="success"
            onDismiss={dismissMessage}
          />
        </div>
      ) : null}

      <button
        type="submit"
        className={cn(authPrimaryButtonClass, "mt-5", undimmed)}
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
      <div className="my-4 flex items-center gap-3 text-xs text-white/60">
        <span className="h-px flex-1 bg-white/10" aria-hidden="true" />
        {t("loginOr")}
        <span className="h-px flex-1 bg-white/10" aria-hidden="true" />
      </div>
      <button
        type="button"
        className={cn(authSecondaryButtonClass, undimmed)}
        disabled={loginBusy || loading}
        onClick={() => {
          void handleMagicLink()
        }}
      >
        {t("loginSendMagicLink")}
      </button>
    </form>
  )
}

"use client"

import { useSearchParams } from "next/navigation"
import { useCallback, useState } from "react"

import {
  authCardClass,
  authFieldClass,
  authPrimaryButtonClass,
} from "@/components/auth/auth-styles"
import { useLanguage } from "@/components/i18n/LanguageProvider"
import { FormNotice } from "@/components/ui/form-notice"
import { useSyncedState } from "@/lib/react/use-keyed-state"
import { cn } from "cn"

export function InviteAcceptForm() {
  const { t } = useLanguage()
  const searchParams = useSearchParams()
  const emailParam = searchParams.get("email")?.trim().toLowerCase() ?? ""
  const tokenParam = searchParams.get("token")?.trim().toLowerCase() ?? ""
  const [email, setEmail] = useSyncedState(emailParam)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const dismissError = useCallback(() => setError(null), [])
  const dismissNotice = useCallback(() => setNotice(null), [])

  async function handleAccept() {
    const nextEmail = email.trim().toLowerCase()
    if (!nextEmail) {
      setError(t("inviteAcceptEmailRequired"))
      return
    }
    if (!tokenParam) {
      setError(t("inviteAcceptError"))
      return
    }

    setSubmitting(true)
    setError(null)
    setNotice(null)

    try {
      const response = await fetch("/api/auth/redeem-invite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: nextEmail, token: tokenParam }),
      })
      const data = (await response.json()) as {
        error?: string
        url?: string
        alreadyActive?: boolean
        redirectUrl?: string
      }

      if (!response.ok) {
        throw new Error(
          data.error === "invite_expired" ? t("loginInviteExpired") : t("inviteAcceptError")
        )
      }

      if (data.alreadyActive && data.redirectUrl) {
        setNotice(t("inviteAcceptAlreadyActive"))
        window.setTimeout(() => {
          window.location.href = data.redirectUrl!
        }, 1200)
        return
      }

      if (!data.url) {
        throw new Error(t("inviteAcceptError"))
      }

      window.location.href = data.url
    } catch (acceptError) {
      setError(
        acceptError instanceof Error ? acceptError.message : t("inviteAcceptError")
      )
      setSubmitting(false)
    }
  }

  return (
    <div className={authCardClass}>
      <label className="grid gap-1.5">
        <span className="text-sm text-white/75">{t("email")}</span>
        <input
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          className={authFieldClass}
        />
      </label>

      {error ? (
        <div className="mt-4">
          <FormNotice
            appearance="dark"
            message={error}
            tone="error"
            autoDismissMs={8000}
            onDismiss={dismissError}
          />
        </div>
      ) : null}
      {notice ? (
        <div className="mt-4">
          <FormNotice
            appearance="dark"
            message={notice}
            tone="success"
            autoDismissMs={5000}
            onDismiss={dismissNotice}
          />
        </div>
      ) : null}

      <button
        type="button"
        className={cn(authPrimaryButtonClass, "mt-5")}
        disabled={submitting}
        onClick={() => void handleAccept()}
      >
        {submitting ? t("inviteAcceptSubmitting") : t("inviteAcceptButton")}
      </button>
    </div>
  )
}

"use client"

import { CheckIcon, CircleIcon, XIcon } from "lucide-react"

import { authFieldClass } from "@/components/auth/auth-styles"
import { useLanguage } from "@/components/i18n/LanguageProvider"
import { cn } from "cn"

const baseFieldClass =
  "h-11 w-full rounded-[15px] border bg-white px-3 text-sm outline-none transition-colors placeholder:text-muted-foreground/70 focus:ring-1"

type MatchingPasswordFieldsProps = {
  password: string
  confirmPassword: string
  onPasswordChange: (value: string) => void
  onConfirmPasswordChange: (value: string) => void
  disabled?: boolean
  /** Show the built-in requirements checklist under the fields (default true). */
  showRequirements?: boolean
  /** "split" puts new + confirm side by side on wider screens. */
  layout?: "stack" | "split"
  /** Override the input styling (e.g. match another page's fields). */
  fieldClassName?: string
  /** "dark" is for the dark sign-in screens. */
  appearance?: "light" | "dark"
}

export function RequirementRow({
  met,
  label,
  tone = "neutral",
  appearance = "light",
}: {
  met: boolean
  label: string
  tone?: "neutral" | "success" | "error"
  appearance?: "light" | "dark"
}) {
  const dark = appearance === "dark"
  return (
    <li
      className={cn(
        "flex items-center gap-2 text-[13px]",
        met
          ? dark
            ? "text-emerald-300"
            : "text-emerald-700"
          : tone === "error"
            ? dark
              ? "text-red-300"
              : "text-red-700"
            : dark
              ? "text-white/65"
              : "text-muted-foreground"
      )}
    >
      {met ? (
        <CheckIcon className="size-3.5 shrink-0" aria-hidden="true" />
      ) : tone === "error" ? (
        <XIcon className="size-3.5 shrink-0" aria-hidden="true" />
      ) : (
        <CircleIcon className="size-3.5 shrink-0 opacity-50" aria-hidden="true" />
      )}
      <span>{label}</span>
    </li>
  )
}

/** A symbol or punctuation character — letters (including æ, ø, å), digits and spaces don't count. */
export function hasSpecialCharacter(password: string): boolean {
  return /[^\p{L}\p{N}\s]/u.test(password)
}

export function getMatchingPasswordState(password: string, confirmPassword: string) {
  const hasMinLength = password.length >= 8
  const hasConfirmInput = confirmPassword.length > 0
  const passwordsMatch = hasConfirmInput && password === confirmPassword
  const showMismatch = hasConfirmInput && password !== confirmPassword

  return {
    hasMinLength,
    hasConfirmInput,
    passwordsMatch,
    showMismatch,
    isValid: hasMinLength && passwordsMatch,
  }
}

export function MatchingPasswordFields({
  password,
  confirmPassword,
  onPasswordChange,
  onConfirmPasswordChange,
  disabled = false,
  showRequirements = true,
  layout = "stack",
  fieldClassName,
  appearance = "light",
}: MatchingPasswordFieldsProps) {
  const { t } = useLanguage()
  const { hasMinLength, passwordsMatch, showMismatch } = getMatchingPasswordState(
    password,
    confirmPassword
  )
  const custom = fieldClassName !== undefined
  const dark = appearance === "dark"
  const labelClass = dark
    ? "text-white/75"
    : cn(
        "font-medium",
        custom ? "text-[13px] font-semibold text-foreground" : "text-muted-foreground"
      )

  return (
    <div className={cn("grid gap-5", layout === "split" && "sm:grid-cols-2")}>
      <label className="grid content-start gap-2 text-sm">
        <span className={labelClass}>
          {t("newPasswordLabel")}
        </span>
        <input
          type="password"
          autoComplete="new-password"
          required
          disabled={disabled}
          value={password}
          onChange={(event) => onPasswordChange(event.target.value)}
          className={cn(
            fieldClassName ?? (dark ? authFieldClass : baseFieldClass),
            dark && password.length > 0 && !hasMinLength && "border-amber-300/60",
            dark && hasMinLength && "border-emerald-300/60",
            !custom &&
              !dark &&
              (password.length > 0 && !hasMinLength
                ? "border-amber-300 focus:ring-amber-200"
                : hasMinLength
                  ? "border-emerald-300 focus:ring-emerald-200"
                  : "border-border focus:ring-ring")
          )}
        />
      </label>

      <label className="grid content-start gap-2 text-sm">
        <span className={labelClass}>
          {t("confirmPasswordLabel")}
        </span>
        <input
          type="password"
          autoComplete="new-password"
          required
          disabled={disabled}
          value={confirmPassword}
          onChange={(event) => onConfirmPasswordChange(event.target.value)}
          aria-invalid={showMismatch}
          aria-describedby={showRequirements ? "password-match-status" : undefined}
          className={cn(
            fieldClassName ?? (dark ? authFieldClass : baseFieldClass),
            dark && showMismatch && "border-red-300/60",
            dark && passwordsMatch && "border-emerald-300/60",
            !custom &&
              !dark &&
              (showMismatch
                ? "border-red-300 focus:ring-red-200"
                : passwordsMatch
                  ? "border-emerald-300 focus:ring-emerald-200"
                  : "border-border focus:ring-ring")
          )}
        />
        {showRequirements && confirmPassword.length > 0 ? (
          <p
            id="password-match-status"
            className={cn(
              "text-[13px] font-medium",
              showMismatch
                ? dark
                  ? "text-red-300"
                  : "text-red-700"
                : dark
                  ? "text-emerald-300"
                  : "text-emerald-700"
            )}
            role="status"
          >
            {showMismatch ? t("passwordMatchMismatch") : t("passwordMatchSuccess")}
          </p>
        ) : null}
      </label>

      {showRequirements ? (
        <ul
          className={cn(
            "grid gap-1.5 rounded-xl border px-3.5 py-3",
            dark ? "border-white/10 bg-black/20" : "border-border bg-[#faf8f6]/80",
            layout === "split" && "sm:col-span-2"
          )}
        >
          <RequirementRow
            met={hasMinLength}
            label={t("passwordRequirementLength")}
            appearance={appearance}
          />
          <RequirementRow
            met={passwordsMatch}
            label={t("passwordRequirementMatch")}
            tone={showMismatch ? "error" : "neutral"}
            appearance={appearance}
          />
        </ul>
      ) : null}
    </div>
  )
}

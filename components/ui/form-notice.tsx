"use client"

import { useCallback } from "react"
import {
  AlertCircleIcon,
  CheckCircle2Icon,
  InfoIcon,
  TriangleAlertIcon,
  XIcon,
} from "lucide-react"

import { useAutoDismiss } from "@/hooks/useAutoDismiss"
import { cn } from "cn"

type FormNoticeProps = {
  message: string
  tone?: "error" | "success" | "warning" | "info"
  onDismiss: () => void
  autoDismissMs?: number
  dismissLabel?: string
  size?: "sm" | "md"
  dismissible?: boolean
  className?: string
  /** "dark" is for the dark sign-in screens. */
  appearance?: "light" | "dark"
}

const toneStyles = {
  error: {
    box: "border-red-200/90 bg-red-50/95 text-red-900 shadow-[0_1px_2px_rgba(127,29,29,0.06)]",
    icon: "text-red-600",
    progress: "bg-red-500/35",
    dismiss: "text-red-700 hover:bg-red-100/80",
  },
  success: {
    box: "border-emerald-200/90 bg-emerald-50/95 text-emerald-900 shadow-[0_1px_2px_rgba(6,78,59,0.06)]",
    icon: "text-emerald-600",
    progress: "bg-emerald-500/35",
    dismiss: "text-emerald-700 hover:bg-emerald-100/80",
  },
  warning: {
    box: "border-amber-200/90 bg-amber-50/95 text-amber-950 shadow-[0_1px_2px_rgba(146,64,14,0.06)]",
    icon: "text-amber-600",
    progress: "bg-amber-500/35",
    dismiss: "text-amber-800 hover:bg-amber-100/80",
  },
  info: {
    box: "border-[#1877F2]/30 bg-[#1877F2]/8 text-[#0d3d7a] shadow-[0_1px_2px_rgba(24,119,242,0.08)]",
    icon: "text-[#1877F2]",
    progress: "bg-[#1877F2]/35",
    dismiss: "text-[#0d3d7a] hover:bg-[#1877F2]/10",
  },
} as const

const darkToneStyles = {
  error: {
    box: "border-red-400/30 bg-red-500/15 text-red-100",
    icon: "text-red-300",
    progress: "bg-red-300/50",
    dismiss: "text-red-200 hover:bg-white/10",
  },
  success: {
    box: "border-emerald-400/30 bg-emerald-500/15 text-emerald-100",
    icon: "text-emerald-300",
    progress: "bg-emerald-300/50",
    dismiss: "text-emerald-200 hover:bg-white/10",
  },
  warning: {
    box: "border-amber-400/30 bg-amber-500/15 text-amber-100",
    icon: "text-amber-300",
    progress: "bg-amber-300/50",
    dismiss: "text-amber-200 hover:bg-white/10",
  },
  info: {
    box: "border-sky-400/30 bg-sky-500/15 text-sky-100",
    icon: "text-sky-300",
    progress: "bg-sky-300/50",
    dismiss: "text-sky-200 hover:bg-white/10",
  },
} as const

function ToneIcon({
  tone,
  iconClass,
}: {
  tone: FormNoticeProps["tone"]
  iconClass: string
}) {
  const className = cn("size-4 shrink-0", iconClass)
  if (tone === "success") {
    return <CheckCircle2Icon className={className} aria-hidden="true" />
  }
  if (tone === "warning") {
    return <TriangleAlertIcon className={className} aria-hidden="true" />
  }
  if (tone === "info") {
    return <InfoIcon className={className} aria-hidden="true" />
  }
  return <AlertCircleIcon className={className} aria-hidden="true" />
}

type FormNoticeStackProps = {
  /** Non-dismissible status while an action is in flight (e.g. submitting). */
  progress?: string | null
  error?: string | null
  success?: string | null
  warning?: string | null
  info?: string | null
  onDismissError?: () => void
  onDismissSuccess?: () => void
  onDismissWarning?: () => void
  onDismissInfo?: () => void
  dismissLabel?: string
  size?: "sm" | "md"
  className?: string
  successAutoDismissMs?: number
  errorAutoDismissMs?: number
  warningAutoDismissMs?: number
  infoAutoDismissMs?: number
  /** When true, progress uses blue info styling and a spinner. */
  progressAsInfo?: boolean
}

/** Shared placement for form success, error, and warning messages. */
export function FormNoticeStack({
  progress,
  error,
  success,
  warning,
  info,
  onDismissError,
  onDismissSuccess,
  onDismissWarning,
  onDismissInfo,
  dismissLabel = "Dismiss",
  size = "md",
  className,
  successAutoDismissMs = 5000,
  errorAutoDismissMs = 6000,
  warningAutoDismissMs = 0,
  infoAutoDismissMs = 0,
  progressAsInfo = false,
}: FormNoticeStackProps) {
  const hasAny = Boolean(progress || error || success || warning || info)
  if (!hasAny) return null

  return (
    <div
      className={cn(
        "pointer-events-none fixed right-4 bottom-4 z-50 flex flex-col items-end gap-2",
        className
      )}
    >
      {progress ? (
        <FormNotice
          message={progress}
          tone={progressAsInfo ? "info" : "warning"}
          size={size}
          autoDismissMs={0}
          dismissible={false}
          onDismiss={() => undefined}
        />
      ) : null}
      {error ? (
        <FormNotice
          message={error}
          tone="error"
          size={size}
          autoDismissMs={errorAutoDismissMs}
          dismissLabel={dismissLabel}
          onDismiss={onDismissError ?? (() => undefined)}
        />
      ) : null}
      {success ? (
        <FormNotice
          message={success}
          tone="success"
          size={size}
          autoDismissMs={successAutoDismissMs}
          dismissLabel={dismissLabel}
          onDismiss={onDismissSuccess ?? (() => undefined)}
        />
      ) : null}
      {warning ? (
        <FormNotice
          message={warning}
          tone="warning"
          size={size}
          autoDismissMs={warningAutoDismissMs}
          dismissLabel={dismissLabel}
          dismissible={warningAutoDismissMs > 0}
          onDismiss={onDismissWarning ?? (() => undefined)}
        />
      ) : null}
      {info ? (
        <FormNotice
          message={info}
          tone="info"
          size={size}
          autoDismissMs={infoAutoDismissMs}
          dismissLabel={dismissLabel}
          dismissible={infoAutoDismissMs > 0}
          onDismiss={onDismissInfo ?? (() => undefined)}
        />
      ) : null}
    </div>
  )
}

export function FormNotice({
  message,
  tone = "error",
  onDismiss,
  autoDismissMs = 6000,
  dismissLabel = "Dismiss",
  size = "md",
  dismissible = true,
  className,
  appearance = "light",
}: FormNoticeProps) {
  const dismiss = useCallback(() => onDismiss(), [onDismiss])
  const styles = (appearance === "dark" ? darkToneStyles : toneStyles)[tone]
  useAutoDismiss(autoDismissMs > 0 ? message : null, dismiss, autoDismissMs)

  return (
    <div
      className={cn(
        "pointer-events-auto relative overflow-hidden rounded-xl border shadow-lg animate-in fade-in-0 slide-in-from-bottom-2 duration-200",
        styles.box,
        className
      )}
      role={tone === "error" ? "alert" : "status"}
    >
      <div
        className={cn(
          "flex items-center gap-2.5 pr-1",
          size === "sm"
            ? "px-3 py-2.5 text-[12px] leading-snug"
            : "px-4 py-3 text-sm leading-normal"
        )}
      >
        <span className="flex items-center">
          <ToneIcon tone={tone} iconClass={styles.icon} />
        </span>
        <p className="min-w-0 flex-1 font-medium">{message}</p>
        {dismissible ? (
          <button
            type="button"
            onClick={dismiss}
            className={cn("shrink-0 rounded-md p-1 transition-colors", styles.dismiss)}
            aria-label={dismissLabel}
          >
            <XIcon className="size-3.5" aria-hidden="true" />
          </button>
        ) : null}
      </div>
      {autoDismissMs > 0 ? (
        <div
          className={cn("h-0.5 w-full", appearance === "dark" ? "bg-white/10" : "bg-black/[0.04]")}
          aria-hidden="true"
        >
          <div
            key={message}
            className={cn(
              "h-full w-full origin-left [animation-name:form-notice-progress] [animation-timing-function:linear] [animation-fill-mode:forwards]",
              styles.progress
            )}
            style={{ animationDuration: `${autoDismissMs}ms` }}
          />
        </div>
      ) : null}
    </div>
  )
}

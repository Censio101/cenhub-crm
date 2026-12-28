"use client"

import { useMemo, useRef, useState } from "react"
import { CheckIcon, Loader2Icon } from "lucide-react"

import { AdminSwitch } from "@/components/admin/AdminSwitch"
import {
  adminFieldClass,
  adminOutlineButtonClass,
  adminSectionCardClass,
} from "@/components/admin/admin-ui-styles"
import { LeadWelcomeEditor } from "@/components/admin/LeadWelcomeEditor"
import { useLanguage } from "@/components/i18n/LanguageProvider"
import { Button } from "@/components/ui/button"
import {
  normalizeWelcomeBody,
  renderWelcomeEmail,
  WELCOME_SUBJECT_MAX,
  welcomeValues,
  type WelcomeLogo,
  type WelcomeNode,
} from "@/lib/email/lead-welcome-email"
import type { MessageKey } from "@/lib/i18n"
import {
  parseLeadWelcomeInput,
  type LeadWelcomeInputError,
  type LeadWelcomeSettings,
} from "@/lib/leads/lead-welcome-settings"
import { isValidNotifyEmail } from "@/lib/onboarding/notify-emails"
import { useAsyncEffect } from "@/lib/react/use-async-effect"
import { cn } from "cn"

type Loaded = {
  settings: LeadWelcomeSettings
  funnels: { id: string; name: string }[]
  preview: { companyName: string; service: string; logo: WelcomeLogo }
}

type Notice = { tone: "ok" | "error"; key: MessageKey }

const EMPTY_BODY: WelcomeNode = { type: "doc", content: [{ type: "paragraph" }] }

const INPUT_ERRORS: Record<LeadWelcomeInputError, MessageKey> = {
  sender_name: "welcomeEmailErrorSenderName",
  reply_to: "welcomeEmailErrorReplyTo",
  subject: "welcomeEmailErrorSubject",
  body: "welcomeEmailErrorBody",
  funnels: "welcomeEmailErrorFunnels",
  invalid: "welcomeEmailErrorSave",
}

const TEST_ERRORS: Record<string, MessageKey> = {
  to: "welcomeEmailErrorTestAddress",
  mailgun_missing: "clientEmailDeliverySkip_mailgun_missing",
  outbound_blocked: "clientEmailDeliverySkip_outbound_blocked",
}

/** The welcome email a new lead gets: text on the left, the real email on the right. */
export function LeadWelcomeEmailTab({ slug }: { slug: string }) {
  const { t } = useLanguage()
  const subjectRef = useRef<HTMLInputElement>(null)
  const [data, setData] = useState<Loaded | null>(null)
  const [draft, setDraft] = useState<LeadWelcomeSettings | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [editorKey, setEditorKey] = useState(0)
  const [busy, setBusy] = useState<"save" | "test" | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [testTo, setTestTo] = useState("")
  const [testNotice, setTestNotice] = useState<Notice | null>(null)
  const path = `/api/admin/organizations/${encodeURIComponent(slug)}/lead-welcome-email`

  useAsyncEffect(
    async (signal) => {
      try {
        const response = await fetch(path, { cache: "no-store" })
        if (!response.ok) throw new Error("load failed")
        const loaded = (await response.json()) as Loaded
        if (signal.cancelled) return
        setData(loaded)
        setDraft(loaded.settings)
      } catch {
        if (!signal.cancelled) setLoadError(true)
      }
    },
    [path]
  )

  const preview = useMemo(() => {
    if (!data || !draft) return null
    const mail = renderWelcomeEmail({
      subject: draft.subject,
      body: draft.body,
      values: welcomeValues({
        fullName: "Anna Jensen",
        services: [data.preview.service],
        companyName: data.preview.companyName,
      }),
      logo: draft.showLogo ? data.preview.logo : null,
    })
    // A click on a link must not replace the preview.
    return { ...mail, html: mail.html.replace("<head>", '<head><base target="_blank" />') }
  }, [data, draft])

  if (loadError) {
    return <p className="text-sm text-danger-foreground">{t("clientEmailLoadError")}</p>
  }
  if (!data || !draft || !preview) {
    return <div className="skeleton-shimmer h-[34rem] rounded-2xl" aria-hidden="true" />
  }

  const change = (patch: Partial<LeadWelcomeSettings>) => {
    setNotice(null)
    setDraft((current) => (current ? { ...current, ...patch } : current))
  }
  const changed = JSON.stringify(draft) !== JSON.stringify(data.settings)
  const parsed = parseLeadWelcomeInput(
    draft,
    data.funnels.map((funnel) => funnel.id)
  )
  const status: Notice | null =
    changed && !parsed.ok
      ? { tone: "error", key: INPUT_ERRORS[parsed.error] }
      : (notice ?? (changed ? { tone: "ok", key: "followUpUnsaved" } : null))

  async function save() {
    if (!draft || busy) return
    setBusy("save")
    setNotice(null)
    try {
      const response = await fetch(path, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      })
      if (!response.ok) throw new Error("save failed")
      const { settings } = (await response.json()) as { settings: LeadWelcomeSettings }
      setData((current) => (current ? { ...current, settings } : current))
      setDraft(settings)
      setNotice({ tone: "ok", key: "followUpSaved" })
    } catch {
      setNotice({ tone: "error", key: "welcomeEmailErrorSave" })
    } finally {
      setBusy(null)
    }
  }

  async function sendTest() {
    if (!draft || busy) return
    setBusy("test")
    setTestNotice(null)
    try {
      const response = await fetch(`${path}/test`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to: testTo, settings: draft }),
      })
      const result = (await response.json().catch(() => ({}))) as { error?: string }
      setTestNotice(
        response.ok
          ? { tone: "ok", key: "clientEmailTestOk" }
          : {
              tone: "error",
              key:
                TEST_ERRORS[result.error ?? ""] ??
                INPUT_ERRORS[result.error as LeadWelcomeInputError] ??
                "clientEmailTestError",
            }
      )
    } catch {
      setTestNotice({ tone: "error", key: "clientEmailTestError" })
    } finally {
      setBusy(null)
    }
  }

  /** Puts a field in the subject when the cursor is there. */
  function insertInSubject(token: string): boolean {
    const input = subjectRef.current
    if (!input || document.activeElement !== input) return false
    const start = input.selectionStart ?? input.value.length
    const next = input.value.slice(0, start) + token + input.value.slice(input.selectionEnd ?? start)
    change({ subject: next.slice(0, WELCOME_SUBJECT_MAX) })
    requestAnimationFrame(() => input.setSelectionRange(start + token.length, start + token.length))
    return true
  }

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <form
        className="grid min-w-0 gap-5"
        onSubmit={(event) => {
          event.preventDefault()
          void save()
        }}
      >
        <section className={cn(adminSectionCardClass, "grid gap-5 p-5")}>
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-base font-semibold">{t("welcomeEmailSwitch")}</h2>
            <AdminSwitch
              checked={draft.enabled}
              disabled={busy === "save"}
              label={t("welcomeEmailSwitch")}
              onChange={(enabled) => change({ enabled })}
            />
          </div>

          <fieldset className="min-w-0">
            <legend className="mb-1.5 text-sm text-muted-foreground">{t("welcomeEmailWebhooks")}</legend>
            {data.funnels.length === 0 ? (
              <p className="text-sm">{t("clientEmailWebhooksEmpty")}</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {data.funnels.map((funnel) => {
                  const selected = draft.funnelIds.includes(funnel.id)
                  return (
                    <button
                      key={funnel.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() =>
                        change({
                          funnelIds: selected
                            ? draft.funnelIds.filter((id) => id !== funnel.id)
                            : [...draft.funnelIds, funnel.id],
                        })
                      }
                      className={cn(
                        "inline-flex min-h-9 max-w-full items-center gap-1.5 rounded-full border px-3.5 text-left text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-primary/30 focus-visible:outline-none",
                        selected
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-[#d3c3b2] bg-white text-foreground hover:border-primary/45"
                      )}
                    >
                      {selected ? <CheckIcon className="size-4 shrink-0" aria-hidden /> : null}
                      <span className="min-w-0 truncate">{funnel.name}</span>
                    </button>
                  )
                })}
              </div>
            )}
          </fieldset>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="grid gap-1.5 text-sm">
              <span className="text-muted-foreground">{t("welcomeEmailSenderName")}</span>
              <input
                value={draft.senderName}
                maxLength={100}
                onChange={(event) => change({ senderName: event.target.value })}
                className={adminFieldClass}
              />
            </label>
            <label className="grid gap-1.5 text-sm">
              <span className="text-muted-foreground">{t("welcomeEmailReplyTo")}</span>
              <input
                type="text"
                inputMode="email"
                autoComplete="off"
                value={draft.replyTo}
                onChange={(event) => change({ replyTo: event.target.value })}
                className={adminFieldClass}
              />
            </label>
          </div>

          <label className="grid gap-1.5 text-sm">
            <span className="text-muted-foreground">{t("clientEmailSubjectLabel")}</span>
            <input
              ref={subjectRef}
              value={draft.subject}
              maxLength={WELCOME_SUBJECT_MAX}
              onChange={(event) => change({ subject: event.target.value })}
              className={adminFieldClass}
            />
          </label>

          <div className="grid gap-1.5 text-sm">
            <span className="text-muted-foreground">{t("welcomeEmailMessage")}</span>
            <LeadWelcomeEditor
              key={editorKey}
              initial={draft.body}
              onChange={(body) => change({ body: normalizeWelcomeBody(body) ?? EMPTY_BODY })}
              onInsertField={insertInSubject}
            />
          </div>

          <div className="flex items-center justify-between gap-4">
            <span className="text-sm font-medium">{t("welcomeEmailShowLogo")}</span>
            <AdminSwitch
              checked={draft.showLogo}
              label={t("welcomeEmailShowLogo")}
              onChange={(showLogo) => change({ showLogo })}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5 border-t border-[#efe7de] pt-4">
            <Button type="submit" disabled={!changed || !parsed.ok || busy !== null}>
              {busy === "save" ? <Loader2Icon className="size-4 animate-spin" aria-hidden /> : null}
              {t("followUpSave")}
            </Button>
            <Button
              type="button"
              variant="outline"
              className={adminOutlineButtonClass}
              disabled={!changed || busy !== null}
              onClick={() => {
                setNotice(null)
                setDraft(data.settings)
                setEditorKey((key) => key + 1)
              }}
            >
              {t("followUpCancel")}
            </Button>
            <NoticeText notice={status} />
          </div>
        </section>
      </form>

      <div className="grid min-w-0 gap-5 lg:sticky lg:top-6">
        <section className={cn(adminSectionCardClass, "overflow-hidden")}>
          <div className="border-b border-[#efe7de] px-5 py-4">
            <h2 className="text-xs text-muted-foreground">{t("followUpPreviewTitle")}</h2>
            <p className="mt-1.5 truncate text-base font-semibold" data-testid="welcome-subject">
              {preview.subject}
            </p>
            <p className="truncate text-sm text-muted-foreground">{draft.senderName}</p>
          </div>
          <iframe
            title={t("followUpPreviewTitle")}
            sandbox=""
            srcDoc={preview.html}
            className="block h-[30rem] w-full bg-[#f5f5f4]"
          />
        </section>

        <form
          className={cn(adminSectionCardClass, "grid gap-2 p-5")}
          onSubmit={(event) => {
            event.preventDefault()
            void sendTest()
          }}
        >
          <label htmlFor="welcome-test-to" className="text-sm font-medium">
            {t("clientEmailTest")}
          </label>
          <div className="flex gap-2">
            <input
              id="welcome-test-to"
              type="text"
              inputMode="email"
              autoComplete="email"
              placeholder={t("clientEmailRecipientPlaceholder")}
              value={testTo}
              onChange={(event) => {
                setTestNotice(null)
                setTestTo(event.target.value)
              }}
              className={adminFieldClass}
            />
            <Button
              type="submit"
              variant="outline"
              className={cn(adminOutlineButtonClass, "h-11 shrink-0")}
              disabled={!isValidNotifyEmail(testTo) || busy !== null}
            >
              {busy === "test" ? <Loader2Icon className="size-4 animate-spin" aria-hidden /> : null}
              {t("welcomeEmailTestSend")}
            </Button>
          </div>
          <NoticeText notice={testNotice} />
        </form>
      </div>
    </div>
  )
}

function NoticeText({ notice }: { notice: Notice | null }) {
  const { t } = useLanguage()
  return (
    <span
      role="status"
      className={cn(
        "text-sm empty:hidden",
        notice?.tone === "error" ? "text-danger-foreground" : "text-muted-foreground"
      )}
    >
      {notice ? t(notice.key) : null}
    </span>
  )
}

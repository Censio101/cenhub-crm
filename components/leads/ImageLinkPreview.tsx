"use client"

import { useEffect, useState } from "react"
import { createPortal } from "react-dom"
import { ExternalLinkIcon, ImageOffIcon, Loader2Icon } from "lucide-react"

import { adminOutlineButtonClass } from "@/components/admin/admin-ui-styles"
import { ModalShell } from "@/components/admin/ModalShell"
import { useLanguage } from "@/components/i18n/LanguageProvider"
import { Button } from "@/components/ui/button"
import { clientApiFetch } from "@/lib/data/client-api-fetch"
import { cn } from "cn"

type DialogProps = {
  url: string
  /** Link text shown as the popup title (falls back to a generic title). */
  title?: string
  onClose: () => void
}

/**
 * Shows an image link in a popup on the current page. Some links are pages that contain the
 * picture (Lykke's photo links). Those are resolved to the picture before giving up.
 * Rendered in a portal so tables and scroll areas never clip it or start a pan underneath.
 */
export function ImageLinkPreviewDialog({ url, title, onClose }: DialogProps) {
  const { t } = useLanguage()
  const [displayUrl, setDisplayUrl] = useState(url)
  const [directFailed, setDirectFailed] = useState(false)
  const [resolveDone, setResolveDone] = useState(false)
  const [embeddedFailed, setEmbeddedFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    void clientApiFetch(`/api/lead-sheet/image-preview?url=${encodeURIComponent(url)}`)
      .then(async (response) => {
        const data = (await response.json()) as { src?: unknown }
        return typeof data.src === "string" ? data.src : null
      })
      .then((src) => {
        if (cancelled) return
        if (src && src !== url) setDisplayUrl(src)
        setResolveDone(true)
      })
      .catch(() => {
        if (!cancelled) setResolveDone(true)
      })
    return () => {
      cancelled = true
    }
  }, [url])

  const failed = embeddedFailed || (directFailed && resolveDone && displayUrl === url)

  if (typeof document === "undefined") return null

  return createPortal(
    <ModalShell
      size="xl"
      title={title?.trim() || t("leadSheetImageView")}
      subtitle={url}
      onClose={onClose}
      footer={
        <>
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(
              "mr-auto inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium",
              adminOutlineButtonClass
            )}
          >
            {t("leadSheetImageOpenNewTab")}
            <ExternalLinkIcon className="size-3.5" aria-hidden />
          </a>
          <Button type="button" onClick={onClose}>
            {t("leadSheetNoteClose")}
          </Button>
        </>
      }
    >
      <div className="relative flex min-h-48 items-center justify-center rounded-xl border border-[#e0d7cc] bg-white p-2">
        {failed ? (
          <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
            <ImageOffIcon className="size-8 text-muted-foreground" aria-hidden />
            <p className="max-w-sm text-sm text-muted-foreground">
              {t("leadSheetImagePreviewError")}
            </p>
          </div>
        ) : (
          <>
            {displayUrl === url && directFailed ? (
              <Loader2Icon
                className="absolute size-6 animate-spin text-muted-foreground"
                aria-label={t("leadSheetSaveSaving")}
              />
            ) : null}
            {/* The picture stays visible while it arrives, so a large file paints from the top. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              key={displayUrl}
              src={displayUrl}
              alt={title?.trim() || ""}
              referrerPolicy="no-referrer"
              decoding="async"
              className={cn(
                "max-h-[65vh] w-auto max-w-full rounded-lg object-contain",
                displayUrl === url && directFailed && "hidden"
              )}
              onError={() => {
                if (displayUrl === url) setDirectFailed(true)
                else setEmbeddedFailed(true)
              }}
            />
          </>
        )}
      </div>
    </ModalShell>,
    document.body
  )
}

type ButtonProps = {
  url: string
  text: string
  className?: string
}

/** A link-styled button that opens the image popup (used where a plain hyperlink used to be). */
export function ImageLinkButton({ url, text, className }: ButtonProps) {
  const { t } = useLanguage()
  const [open, setOpen] = useState(false)

  return (
    <>
      <button
        type="button"
        title={url}
        className={cn(
          "inline-flex min-w-0 items-center gap-1 rounded-md text-sm font-medium text-primary underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-primary/30",
          className
        )}
        onClick={() => setOpen(true)}
      >
        <span className="truncate">{text || t("leadSheetImageView")}</span>
      </button>
      {open ? (
        <ImageLinkPreviewDialog url={url} title={text} onClose={() => setOpen(false)} />
      ) : null}
    </>
  )
}

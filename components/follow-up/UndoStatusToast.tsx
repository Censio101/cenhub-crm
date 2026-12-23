"use client"

import { useEffect } from "react"

import { useLanguage } from "@/components/i18n/LanguageProvider"
import { leadStatusLabelKey } from "@/lib/lead-sheet/lead-labels"
import type { Lead, LeadStatusId } from "@/lib/leads"

const SHOWN_MS = 8000

export type StatusUndo = {
  /** Different for every change, so a new one restarts the 8 seconds. */
  key: number
  /** The lead as it was before the change. */
  before: Lead
  status: LeadStatusId
}

export function UndoStatusToast({
  undo,
  onUndo,
  onDone,
}: {
  undo: StatusUndo | null
  onUndo: (undo: StatusUndo) => void
  onDone: () => void
}) {
  const { t } = useLanguage()
  const key = undo?.key

  useEffect(() => {
    if (key === undefined) return
    const timer = window.setTimeout(onDone, SHOWN_MS)
    return () => window.clearTimeout(timer)
  }, [key, onDone])

  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-3 bottom-5 z-[90] flex justify-center"
    >
      {undo ? (
        <div className="pointer-events-auto flex max-w-full items-center gap-3 rounded-lg bg-[#231a14] py-1.5 pr-2 pl-4 text-sm text-white shadow-lg">
          <span className="min-w-0 truncate">
            {undo.before.fullName.trim() || t("followUpUnnamedLead")}:{" "}
            {t(leadStatusLabelKey(undo.status))}
          </span>
          <button
            type="button"
            onClick={() => onUndo(undo)}
            className="min-h-10 shrink-0 rounded-md bg-white/15 px-3.5 font-semibold outline-none hover:bg-white/25 focus-visible:ring-2 focus-visible:ring-white"
          >
            {t("followUpUndo")}
          </button>
        </div>
      ) : null}
    </div>
  )
}

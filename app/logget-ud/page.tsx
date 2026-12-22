"use client"

import Link from "next/link"

import { GuestAuthPageFrame } from "@/components/auth/GuestAuthPageFrame"
import { useLanguage } from "@/components/i18n/LanguageProvider"
import { isBrowserSupabaseConfigured } from "@/lib/supabase/client"

export default function LoggetUdPage() {
  const { t } = useLanguage()
  const usesSupabase = isBrowserSupabaseConfigured()

  return (
    <GuestAuthPageFrame subtitle={t("loggedOutTitle")}>
      <div className="rounded-[22px] border border-white/10 bg-[#1a1614]/85 px-4 py-7 shadow-[0_24px_60px_rgba(0,0,0,0.45)] backdrop-blur-md sm:px-6">
        <p className="text-sm leading-relaxed text-white/75">
          {usesSupabase
            ? t("loggedOutDescription")
            : t("loggedOutDescriptionNoSupabase")}
        </p>
        <Link
          href={usesSupabase ? "/login" : "/"}
          className="mt-5 inline-flex h-11 w-full items-center justify-center rounded-xl bg-[#E4660C] text-sm font-medium text-white hover:bg-[#f07820]"
        >
          {t("loggedOutSignInAgain")}
        </Link>
      </div>
    </GuestAuthPageFrame>
  )
}

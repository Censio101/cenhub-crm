"use client"

import Link from "next/link"

import { authCardClass, authPrimaryButtonClass } from "@/components/auth/auth-styles"
import { GuestAuthPageFrame } from "@/components/auth/GuestAuthPageFrame"
import { useLanguage } from "@/components/i18n/LanguageProvider"
import { isBrowserSupabaseConfigured } from "@/lib/supabase/client"
import { cn } from "cn"

export default function LoggetUdPage() {
  const { t } = useLanguage()
  const usesSupabase = isBrowserSupabaseConfigured()

  return (
    <GuestAuthPageFrame subtitleKey="loggedOutTitle">
      <div className={authCardClass}>
        <p className="text-sm leading-relaxed text-white/75">
          {usesSupabase
            ? t("loggedOutDescription")
            : t("loggedOutDescriptionNoSupabase")}
        </p>
        <Link
          href={usesSupabase ? "/login" : "/"}
          className={cn(authPrimaryButtonClass, "mt-5")}
        >
          {t("loggedOutSignInAgain")}
        </Link>
      </div>
    </GuestAuthPageFrame>
  )
}

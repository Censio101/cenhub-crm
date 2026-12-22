"use client"

import { useLanguage } from "@/components/i18n/LanguageProvider"
import type { MessageKey } from "@/lib/i18n"
import { cn } from "cn"

/** Shared layout for /login, /logget-ud and /auth/*, matching the Censio Internal sign-in screen. */
export function GuestAuthPageFrame({
  children,
  className,
  subtitleKey = "loginDescription",
}: {
  children: React.ReactNode
  className?: string
  subtitleKey?: MessageKey
}) {
  const { t } = useLanguage()

  // overflow-clip, not auto: the glows reach past the edges and must not make this area scroll.
  return (
    <div
      className={cn(
        "relative flex min-h-dvh w-full max-w-full flex-col items-center overflow-clip px-4 pt-8 pb-6 sm:pt-12",
        className
      )}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[linear-gradient(145deg,#E4660C_0%,#8B3A08_28%,#2A211C_58%,#121110_100%)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-32 left-1/2 size-[36rem] -translate-x-1/2 rounded-full bg-[#E4660C]/35 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute right-[-10%] bottom-[-20%] size-[28rem] rounded-full bg-black/40 blur-3xl"
      />
      <div className="relative z-10 my-auto w-full max-w-[24rem] min-w-0">
        <div className="mb-8 text-center">
          <h1 className="text-3xl font-semibold tracking-tight text-white sm:text-[2rem]">
            {t("loginHeading")}
          </h1>
          <p className="mt-2 text-sm text-white/70">{t(subtitleKey)}</p>
        </div>
        {children}
      </div>
      <p className="relative z-10 mt-8 text-xs text-white/60">{t("loginCredit")}</p>
    </div>
  )
}

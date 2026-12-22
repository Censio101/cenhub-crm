"use client"

import Image from "next/image"

import { useLanguage } from "@/components/i18n/LanguageProvider"
import { cn } from "cn"

/** Shared layout for /login and /logget-ud, matching the Censio Internal sign-in screen. */
export function GuestAuthPageFrame({
  children,
  className,
  subtitle,
}: {
  children: React.ReactNode
  className?: string
  subtitle?: string
}) {
  const { t } = useLanguage()

  return (
    <div
      className={cn(
        "relative flex min-h-dvh w-full max-w-full flex-col items-center justify-center overflow-x-hidden overflow-y-auto px-4 py-8 sm:py-12",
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
      <div className="relative z-10 w-full max-w-[24rem] min-w-0">
        <div className="mb-8 text-center">
          <div className="mb-5 flex items-center justify-center gap-3">
            <Image
              src="/censio-logo-white.png"
              alt=""
              width={1024}
              height={251}
              className="h-8 w-auto opacity-95"
              priority
            />
            <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-[1.65rem]">
              {t("loginHeading")}
            </h1>
          </div>
          <p className="text-sm text-white/70">{subtitle ?? t("loginDescription")}</p>
        </div>
        {children}
      </div>
    </div>
  )
}

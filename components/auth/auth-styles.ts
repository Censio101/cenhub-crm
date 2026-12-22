/** Shared styling for the dark sign-in screens (/login, /logget-ud, /auth/*). */

export const authFocusRing =
  "outline-none focus-visible:ring-2 focus-visible:ring-white/80 focus-visible:ring-offset-2 focus-visible:ring-offset-[#1a1614]"

export const authCardClass =
  "rounded-[22px] border border-white/10 bg-[#1a1614]/85 px-4 py-7 shadow-[0_24px_60px_rgba(0,0,0,0.45)] backdrop-blur-md sm:px-6"

export const authFieldClass =
  "h-11 w-full min-w-0 rounded-xl border border-white/15 bg-black/25 px-3 text-base text-white outline-none placeholder:text-white/35 focus:border-[#E4660C]/80 focus:ring-1 focus:ring-[#E4660C]/50"

export const authPrimaryButtonClass = `inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#E4660C] text-sm font-medium text-white hover:bg-[#f07820] disabled:opacity-60 ${authFocusRing}`

export const authSecondaryButtonClass = `inline-flex h-11 w-full items-center justify-center rounded-xl border border-white/15 bg-transparent text-sm text-white/80 hover:bg-white/5 hover:text-white disabled:opacity-60 ${authFocusRing}`

/** Matches `LoginForm` layout so Suspense does not jump when the form loads. */
export function LoginFormSkeleton() {
  return (
    <div className="rounded-[22px] border border-white/10 bg-[#1a1614]/85 px-4 py-7 shadow-[0_24px_60px_rgba(0,0,0,0.45)] backdrop-blur-md sm:px-6">
      <div className="grid gap-1.5">
        <span className="h-4 w-16 animate-pulse rounded bg-white/15" />
        <div className="h-11 animate-pulse rounded-xl bg-white/10" />
      </div>
      <div className="mt-4 grid gap-1.5">
        <span className="h-4 w-20 animate-pulse rounded bg-white/15" />
        <div className="h-11 animate-pulse rounded-xl bg-white/10" />
      </div>
      <div className="mt-5 h-11 animate-pulse rounded-xl bg-[#E4660C]/40" />
    </div>
  )
}

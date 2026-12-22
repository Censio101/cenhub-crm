import { authCardClass } from "@/components/auth/auth-styles"

/** Matches `LoginForm` layout so Suspense does not jump when the form loads. */
export function LoginFormSkeleton() {
  return (
    <div className={authCardClass} aria-hidden="true">
      <div className="grid gap-1.5">
        <div className="flex h-5 items-center">
          <span className="h-4 w-16 animate-pulse rounded bg-white/15" />
        </div>
        <div className="h-11 animate-pulse rounded-xl bg-white/10" />
      </div>
      <div className="mt-4 grid gap-1.5">
        <div className="flex h-5 items-center justify-between">
          <span className="h-4 w-20 animate-pulse rounded bg-white/15" />
          <span className="h-4 w-28 animate-pulse rounded bg-white/10" />
        </div>
        <div className="h-11 animate-pulse rounded-xl bg-white/10" />
      </div>
      <div className="mt-5 h-11 animate-pulse rounded-xl bg-[#E4660C]/40" />
      <div className="my-4 flex h-4 items-center">
        <span className="h-px flex-1 bg-white/10" />
      </div>
      <div className="h-11 animate-pulse rounded-xl border border-white/10 bg-white/5" />
    </div>
  )
}

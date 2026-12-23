import type { ComponentProps } from "react"

import { cn } from "cn"

/** White within the limit, dark red with "!" when overdue. The only red on the page. */
export function timePillClass(overdue: boolean) {
  return cn(
    "inline-flex h-6 shrink-0 items-center rounded-full px-2 text-xs font-semibold whitespace-nowrap tabular-nums",
    overdue ? "bg-[#8f1414] text-white" : "bg-white/80 text-[#231a14]"
  )
}

export function TimePill({
  overdue,
  className,
  children,
  ...props
}: ComponentProps<"span"> & { overdue: boolean }) {
  return (
    <span className={cn(timePillClass(overdue), className)} {...props}>
      {overdue ? "! " : null}
      {children}
    </span>
  )
}

import { adminSectionCardClass } from "@/components/admin/admin-ui-styles"
import { cn } from "cn"

export const ACCESS_LOG_ROW_CLASS = "h-14"

export function StatCardSkeleton() {
  return (
    <article className={cn(adminSectionCardClass, "flex min-h-[5.5rem] flex-col justify-center p-4")}>
      <div className="skeleton-shimmer h-3 w-28 rounded-md" />
      <div className="skeleton-shimmer mt-3 h-6 w-20 rounded-md" />
    </article>
  )
}

export function TableSkeleton({
  rows = 8,
  columns = 4,
}: {
  rows?: number
  columns?: number
}) {
  return (
    <>
      {Array.from({ length: rows }, (_, row) => (
        <tr key={row} className={cn("border-t border-[#efe7df]", ACCESS_LOG_ROW_CLASS)}>
          {Array.from({ length: columns }, (_, column) => (
            <td key={column} className="px-4">
              {column === 0 || column === 1 ? (
                <div className="grid gap-1.5">
                  <div className="skeleton-shimmer h-3.5 w-24 rounded-md" />
                  <div className="skeleton-shimmer h-3 w-16 rounded-md" />
                </div>
              ) : (
                <div className="skeleton-shimmer h-6 w-20 rounded-full" />
              )}
            </td>
          ))}
        </tr>
      ))}
    </>
  )
}

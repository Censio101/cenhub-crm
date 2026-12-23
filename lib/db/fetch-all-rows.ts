/** The database API returns at most this many rows per request, whatever is asked for. */
export const DB_PAGE_SIZE = 1000

type PageResult<T> = {
  data: T[] | null
  error: unknown
  count?: number | null
}

/**
 * Every row of a list that can be longer than one request. The query needs a stable order (end it
 * with `id`) and `count: "exact"`, so the remaining pages can be read at the same time.
 */
export async function fetchAllRows<T extends { id: string }>(
  readPage: (from: number, to: number) => PromiseLike<PageResult<T>>
): Promise<T[]> {
  const first = await readPage(0, DB_PAGE_SIZE - 1)
  if (first.error) throw first.error
  const rows = first.data ?? []
  const total = first.count ?? rows.length
  if (total <= rows.length || rows.length === 0) return rows

  const starts: number[] = []
  for (let from = rows.length; from < total; from += DB_PAGE_SIZE) starts.push(from)
  const rest = await Promise.all(starts.map((from) => readPage(from, from + DB_PAGE_SIZE - 1)))

  // A row added between two requests moves the others along, so one row can come back twice.
  const byId = new Map(rows.map((row) => [row.id, row]))
  for (const page of rest) {
    if (page.error) throw page.error
    for (const row of page.data ?? []) byId.set(row.id, row)
  }
  return [...byId.values()]
}

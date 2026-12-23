import { describe, expect, it, vi } from "vitest"

import { DB_PAGE_SIZE, fetchAllRows } from "@/lib/db/fetch-all-rows"

const rowsOf = (n: number) => Array.from({ length: n }, (_, i) => ({ id: String(i) }))

function database(all: { id: string }[]) {
  return vi.fn(async (from: number, to: number) => ({
    data: all.slice(from, Math.min(to + 1, from + DB_PAGE_SIZE)),
    error: null,
    count: all.length,
  }))
}

describe("fetchAllRows", () => {
  it("makes one request when everything fits", async () => {
    const read = database(rowsOf(1000))
    expect(await fetchAllRows(read)).toHaveLength(1000)
    expect(read).toHaveBeenCalledTimes(1)
  })

  it("returns every row, in order, past the limit", async () => {
    const all = rowsOf(2345)
    expect(await fetchAllRows(database(all))).toEqual(all)
  })

  it("does not return a row twice when the list shifts between requests", async () => {
    const read = vi.fn(async (from: number) => ({
      data: from === 0 ? rowsOf(1000) : [{ id: "999" }, { id: "1000" }],
      error: null,
      count: 1001,
    }))
    const rows = await fetchAllRows(read)
    expect(new Set(rows.map((row) => row.id)).size).toBe(rows.length)
    expect(rows).toHaveLength(1001)
  })

  it("fails instead of returning a partial list", async () => {
    const read = vi.fn(async (from: number) =>
      from === 0
        ? { data: rowsOf(1000), error: null, count: 1500 }
        : { data: null, error: new Error("timeout"), count: null }
    )
    await expect(fetchAllRows(read)).rejects.toThrow("timeout")
  })
})

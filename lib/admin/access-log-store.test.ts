import { beforeEach, describe, expect, it, vi } from "vitest"

const signOut = vi.fn()

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      getUser: async () => ({ data: { user: { id: "user-1" } } }),
      getSession: async () => ({
        data: {
          session: {
            access_token: tokenWith({ session_id: "sess-1" }),
          },
        },
      }),
      signOut,
    },
  }),
}))

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from(table: string) {
      if (table === "profiles") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: "user-1",
                  organization_id: "org-a",
                  role: "client_user",
                  email: "a@example.com",
                  full_name: "A",
                },
              }),
            }),
          }),
          update: () => ({ eq: async () => ({ error: null }) }),
        }
      }
      if (table === "organizations") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { name: "Client A" } }),
            }),
          }),
        }
      }
      return {
        insert: () => {
          throw new Error("database unavailable")
        },
      }
    },
  }),
}))

import { recordAccessLogout } from "@/lib/admin/access-log-store"

function tokenWith(payload: Record<string, unknown>) {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url")
  return `${encode({ alg: "none" })}.${encode(payload)}.sig`
}

describe("recordAccessLogout", () => {
  beforeEach(() => {
    signOut.mockReset()
    signOut.mockResolvedValue({ error: null })
  })

  it("still signs out when writing the log throws", async () => {
    await expect(recordAccessLogout()).resolves.toEqual({ ok: true })
    expect(signOut).toHaveBeenCalledOnce()
  })
})

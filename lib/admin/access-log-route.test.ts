import { beforeEach, describe, expect, it, vi } from "vitest"

import { AdminAuthError } from "@/lib/auth/require-censio-admin"

const mocks = vi.hoisted(() => ({
  requireCensioAdmin: vi.fn(),
  listAccessEvents: vi.fn(),
  getOrganizationBySlug: vi.fn(),
}))

vi.mock("@/lib/auth/require-censio-admin", async () => {
  const actual = await vi.importActual<typeof import("@/lib/auth/require-censio-admin")>(
    "@/lib/auth/require-censio-admin"
  )
  return {
    ...actual,
    requireCensioAdmin: mocks.requireCensioAdmin,
  }
})

vi.mock("@/lib/admin/access-log-store", () => ({
  listAccessEvents: mocks.listAccessEvents,
}))

vi.mock("@/lib/db/organizations-repository", () => ({
  getOrganizationBySlug: mocks.getOrganizationBySlug,
}))

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({}),
}))

import { GET as getAdminLog } from "@/app/api/admin/access-log/route"
import { GET as getClientLog } from "@/app/api/admin/organizations/[slug]/access-log/route"

describe("access log APIs", () => {
  beforeEach(() => {
    mocks.requireCensioAdmin.mockReset()
    mocks.listAccessEvents.mockReset()
    mocks.getOrganizationBySlug.mockReset()
  })

  it("returns 403 for a non-admin on both read APIs", async () => {
    mocks.requireCensioAdmin.mockRejectedValue(new AdminAuthError("Forbidden"))

    const adminResponse = await getAdminLog(new Request("http://localhost/api/admin/access-log"))
    const clientResponse = await getClientLog(new Request("http://localhost/api/admin/organizations/a/access-log"), {
      params: Promise.resolve({ slug: "client-a" }),
    })

    expect(adminResponse.status).toBe(403)
    expect(clientResponse.status).toBe(403)
    expect(mocks.listAccessEvents).not.toHaveBeenCalled()
  })

  it("loads only the requested client's rows", async () => {
    mocks.requireCensioAdmin.mockResolvedValue({ userId: "admin", role: "censio_admin" })
    mocks.getOrganizationBySlug.mockResolvedValue({ id: "org-a", slug: "client-a" })
    mocks.listAccessEvents.mockResolvedValue({ events: [], page: 1, pageSize: 50, total: 0, summary: null })

    const response = await getClientLog(
      new Request("http://localhost/api/admin/organizations/client-a/access-log?summary=1"),
      { params: Promise.resolve({ slug: "client-a" }) }
    )

    expect(response.status).toBe(200)
    expect(mocks.listAccessEvents).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ audience: "clients", organizationId: "org-a", includeSummary: true })
    )
  })
})

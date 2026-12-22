import { describe, expect, it } from "vitest"

import {
  accessRangeStart,
  buildAccessEventInsert,
  isUniqueViolation,
  laterIso,
  parseAccessLogQuery,
  searchFilter,
} from "@/lib/admin/access-log"
import { sessionIdFromAccessToken } from "@/lib/auth/access-session-id"

function tokenWith(payload: Record<string, unknown>) {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url")
  return `${encode({ alg: "none" })}.${encode(payload)}.sig`
}

describe("access log", () => {
  it("reads the session id from the access token", () => {
    expect(sessionIdFromAccessToken(tokenWith({ session_id: "sess-1" }))).toBe("sess-1")
    expect(sessionIdFromAccessToken(tokenWith({}))).toBeNull()
  })

  it("skips a row when the profile is missing", () => {
    expect(
      buildAccessEventInsert({
        event: "login",
        sessionId: "sess-1",
        profile: null,
        organizationName: "Scantherm",
      })
    ).toBeNull()
  })

  it("keeps a client on their organization and an admin off every client", () => {
    const client = buildAccessEventInsert({
      event: "login",
      sessionId: "sess-1",
      profile: {
        id: "user-1",
        organization_id: "org-a",
        role: "client_user",
        email: "a@example.com",
        full_name: "A",
      },
      organizationName: "Client A",
    })
    expect(client?.organization_id).toBe("org-a")

    const admin = buildAccessEventInsert({
      event: "login",
      sessionId: "sess-2",
      profile: {
        id: "admin-1",
        organization_id: "org-a",
        role: "censio_admin",
        email: "admin@example.com",
        full_name: "Admin",
      },
      organizationName: "Client A",
    })
    expect(admin?.organization_id).toBeNull()
    expect(admin?.organization_name).toBeNull()
  })

  it("treats a duplicate session event as already recorded", () => {
    expect(isUniqueViolation({ code: "23505", message: "duplicate key value" })).toBe(true)
    expect(isUniqueViolation({ message: "insert failed" })).toBe(false)
  })

  it("starts Today at Copenhagen midnight", () => {
    const start = accessRangeStart("today", new Date("2026-12-01T22:30:00.000Z"))
    expect(start).toBe("2026-11-30T23:00:00.000Z")
  })

  it("uses the later of the event time and the profile time", () => {
    expect(laterIso("2026-12-01T10:00:00.000Z", "2026-11-01T10:00:00.000Z")).toBe(
      "2026-12-01T10:00:00.000Z"
    )
    expect(laterIso(null, "2026-11-01T10:00:00.000Z")).toBe("2026-11-01T10:00:00.000Z")
  })

  it("does not carry a client filter onto the admin tab", () => {
    const params = new URLSearchParams("audience=admins&client=scantherm&range=7d")
    expect(parseAccessLogQuery(params)).toMatchObject({
      audience: "admins",
      clientSlug: null,
      range: "7d",
    })
  })
})

describe("searchFilter", () => {
  it("keeps the dots in an email, so a full address can be found", () => {
    expect(searchFilter(["full_name", "email"], "test.lead@example.dk")).toBe(
      'full_name.ilike."%test.lead@example.dk%",email.ilike."%test.lead@example.dk%"'
    )
  })

  it("keeps typed text inside the quoted value", () => {
    expect(searchFilter(["email"], "a,b)")).toBe('email.ilike."%a,b)%"')
    expect(searchFilter(["email"], 'x",id.eq.1')).toBe('email.ilike."%x\\",id.eq.1%"')
  })

  it("matches % and _ literally", () => {
    expect(searchFilter(["email"], "50%_a")).toBe('email.ilike."%50\\\\%\\\\_a%"')
  })

  it("returns null when nothing is left to search for", () => {
    expect(searchFilter(["email"], "  ")).toBeNull()
    expect(searchFilter(["email"], "**")).toBeNull()
  })
})

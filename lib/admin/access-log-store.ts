import type { SupabaseClient } from "@supabase/supabase-js"

import {
  ACCESS_LOG_PAGE_SIZE,
  accessLogRoles,
  accessRangeStart,
  accessWindow,
  anonymizeAccessEventsForUser,
  buildAccessEventInsert,
  escapeIlike,
  isPreviewAccessEvent,
  isUniqueViolation,
  laterIso,
  type AccessAudience,
  type AccessEventName,
  type AccessRange,
} from "@/lib/admin/access-log"
import { sessionIdFromAccessToken } from "@/lib/auth/access-session-id"
import { createAdminClient } from "@/lib/supabase/admin"
import { createClient } from "@/lib/supabase/server"

export type AccessEventRow = {
  id: string
  event: AccessEventName
  email: string | null
  fullName: string | null
  role: string
  organizationName: string | null
  organizationSlug: string | null
  createdAt: string
  preview: boolean
}

export type NeverSignedInPerson = {
  id: string
  fullName: string | null
  email: string | null
}

export type AccessLogSummary = {
  lastSignInAt: string | null
  signInsLast30Days: number
  neverSignedIn: NeverSignedInPerson[]
  neverSignedInTotal: number
}

export type AccessLogWorkspaceSummary = {
  signInsLast30Days: number
  activeClients: number
  neverSignedInTotal: number
}

type ListInput = {
  audience: AccessAudience
  range: AccessRange
  event: AccessEventName | null
  q: string
  page: number
  from: string | null
  to: string | null
  hidePreview: boolean
  organizationId: string | null
  includeSummary: boolean
  includeWorkspaceSummary: boolean
  exportAll?: boolean
}

type EventQuery = {
  in: (column: string, values: string[]) => EventQuery
  eq: (column: string, value: string) => EventQuery
  gte: (column: string, value: string) => EventQuery
  lt: (column: string, value: string) => EventQuery
  or: (filters: string) => EventQuery
  order: (column: string, options: { ascending: boolean }) => EventQuery
  range: (from: number, to: number) => PromiseLike<{ data: RawEvent[] | null; error: { message: string } | null; count: number | null }>
}

type RawEvent = {
  id: string
  event: string
  email: string | null
  full_name: string | null
  role: string
  organization_id: string | null
  organization_name: string | null
  session_id: string | null
  created_at: string
}

function applyEventFilters(
  query: EventQuery,
  input: ListInput,
  window: { start: string | null; end: string | null }
) {
  let next = query.in("role", accessLogRoles(input.audience))
  if (input.audience === "clients" && input.organizationId) {
    next = next.eq("organization_id", input.organizationId)
  }
  if (input.event) next = next.eq("event", input.event)
  if (window.start) next = next.gte("created_at", window.start)
  if (window.end) next = next.lt("created_at", window.end)
  if (input.hidePreview) {
    next = next
      .or("email.is.null,email.not.ilike.%@example.com")
      .or("session_id.not.like.preview-%")
  }
  const needle = escapeIlike(input.q)
  if (needle) next = next.or(`full_name.ilike.%${needle}%,email.ilike.%${needle}%`)
  return next
}

export async function listAccessEvents(admin: SupabaseClient, input: ListInput) {
  const window = accessWindow(input)
  const start = input.exportAll ? 0 : (input.page - 1) * ACCESS_LOG_PAGE_SIZE
  const end = input.exportAll ? 4999 : start + ACCESS_LOG_PAGE_SIZE - 1

  const query = applyEventFilters(
    admin
      .from("access_events")
      .select(
        "id, event, email, full_name, role, organization_id, organization_name, session_id, created_at",
        { count: "exact" }
      ) as unknown as EventQuery,
    input,
    window
  )
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(start, end)

  const { data, error, count } = await query
  if (error) throw error

  const orgIds = [
    ...new Set(
      (data ?? [])
        .map((row) => row.organization_id)
        .filter((id): id is string => Boolean(id))
    ),
  ]
  const slugById = new Map<string, string>()
  if (orgIds.length > 0) {
    const { data: organizations, error: orgError } = await admin
      .from("organizations")
      .select("id, slug")
      .in("id", orgIds)
    if (orgError) throw orgError
    for (const organization of organizations ?? []) {
      slugById.set(organization.id as string, organization.slug as string)
    }
  }

  const events: AccessEventRow[] = (data ?? []).map((row) => {
    const email = row.email
    const sessionId = row.session_id
    const organizationId = row.organization_id
    return {
      id: row.id,
      event: row.event as AccessEventName,
      email,
      fullName: row.full_name,
      role: row.role,
      organizationName: row.organization_name,
      organizationSlug: organizationId ? (slugById.get(organizationId) ?? null) : null,
      createdAt: row.created_at,
      preview: isPreviewAccessEvent({ email, sessionId }),
    }
  })

  const summary =
    input.includeSummary && input.organizationId
      ? await loadSummary(admin, input.organizationId, input.hidePreview)
      : null
  const workspaceSummary = input.includeWorkspaceSummary
    ? await loadWorkspaceSummary(admin, input.hidePreview)
    : null

  return {
    events,
    page: input.page,
    pageSize: ACCESS_LOG_PAGE_SIZE,
    total: count ?? events.length,
    summary,
    workspaceSummary,
  }
}

function hidePreviewRows<Q extends { or: (filters: string) => Q }>(query: Q, hidePreview: boolean): Q {
  if (!hidePreview) return query
  return query
    .or("email.is.null,email.not.ilike.%@example.com")
    .or("session_id.not.like.preview-%")
}

async function loadSummary(
  admin: SupabaseClient,
  organizationId: string,
  hidePreview: boolean
): Promise<AccessLogSummary> {
  const since = accessRangeStart("30d")
  const [latestEvent, latestProfile, countResult, never, neverCount] = await Promise.all([
    hidePreviewRows(
      admin
        .from("access_events")
        .select("created_at")
        .eq("organization_id", organizationId)
        .eq("event", "login")
        .order("created_at", { ascending: false })
        .limit(1),
      hidePreview
    ).maybeSingle(),
    admin
      .from("profiles")
      .select("last_sign_in_at")
      .eq("organization_id", organizationId)
      .in("role", accessLogRoles("clients"))
      .not("last_sign_in_at", "is", null)
      .order("last_sign_in_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    hidePreviewRows(
      admin
        .from("access_events")
        .select("id", { count: "exact", head: true })
        .eq("organization_id", organizationId)
        .eq("event", "login")
        .gte("created_at", since ?? new Date(0).toISOString()),
      hidePreview
    ),
    admin
      .from("profiles")
      .select("id, full_name, email")
      .eq("organization_id", organizationId)
      .in("role", accessLogRoles("clients"))
      .is("last_sign_in_at", null)
      .order("full_name", { ascending: true })
      .limit(100),
    admin
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", organizationId)
      .in("role", accessLogRoles("clients"))
      .is("last_sign_in_at", null),
  ])

  if (latestEvent.error) throw latestEvent.error
  if (latestProfile.error) throw latestProfile.error
  if (countResult.error) throw countResult.error
  if (never.error) throw never.error
  if (neverCount.error) throw neverCount.error

  return {
    lastSignInAt: laterIso(
      (latestEvent.data?.created_at as string | null) ?? null,
      (latestProfile.data?.last_sign_in_at as string | null) ?? null
    ),
    signInsLast30Days: countResult.count ?? 0,
    neverSignedIn: (never.data ?? []).map((row) => ({
      id: row.id as string,
      fullName: (row.full_name as string | null) ?? null,
      email: (row.email as string | null) ?? null,
    })),
    neverSignedInTotal: neverCount.count ?? never.data?.length ?? 0,
  }
}

async function loadWorkspaceSummary(
  admin: SupabaseClient,
  hidePreview: boolean
): Promise<AccessLogWorkspaceSummary> {
  const since = accessRangeStart("30d") ?? new Date(0).toISOString()
  const [countResult, loginOrgs, neverCount] = await Promise.all([
    hidePreviewRows(
      admin
        .from("access_events")
        .select("id", { count: "exact", head: true })
        .in("role", accessLogRoles("clients"))
        .eq("event", "login")
        .gte("created_at", since),
      hidePreview
    ),
    hidePreviewRows(
      admin
        .from("access_events")
        .select("organization_id")
        .in("role", accessLogRoles("clients"))
        .eq("event", "login")
        .gte("created_at", since)
        .limit(5000),
      hidePreview
    ),
    admin
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .in("role", accessLogRoles("clients"))
      .is("last_sign_in_at", null),
  ])
  if (countResult.error) throw countResult.error
  if (loginOrgs.error) throw loginOrgs.error
  if (neverCount.error) throw neverCount.error
  const activeClients = new Set(
    (loginOrgs.data ?? [])
      .map((row) => row.organization_id as string | null)
      .filter((id): id is string => Boolean(id))
  ).size
  return {
    signInsLast30Days: countResult.count ?? 0,
    activeClients,
    neverSignedInTotal: neverCount.count ?? 0,
  }
}

async function currentSessionAccess() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { supabase, user: null, sessionId: null, profile: null, organizationName: null }

  const {
    data: { session },
  } = await supabase.auth.getSession()
  const sessionId = sessionIdFromAccessToken(session?.access_token)
  const admin = createAdminClient()
  const { data: profile } = await admin
    .from("profiles")
    .select("id, organization_id, role, email, full_name")
    .eq("id", user.id)
    .maybeSingle()

  let organizationName: string | null = null
  if (profile?.organization_id && profile.role !== "censio_admin") {
    const { data: organization } = await admin
      .from("organizations")
      .select("name")
      .eq("id", profile.organization_id)
      .maybeSingle()
    organizationName = (organization?.name as string | null) ?? null
  }

  return { supabase, user, sessionId, profile, organizationName }
}

/** Records this browser session once. Never throws. */
export async function recordAccessLogin(): Promise<{ ok: true }> {
  try {
    const { user, sessionId, profile, organizationName } = await currentSessionAccess()
    if (!user || !sessionId || !profile) return { ok: true }
    const row = buildAccessEventInsert({
      event: "login",
      sessionId,
      profile,
      organizationName,
    })
    if (!row) return { ok: true }

    const admin = createAdminClient()
    const { error } = await admin.from("access_events").insert(row)
    if (error && !isUniqueViolation(error)) {
      console.error("access login log failed:", error)
      return { ok: true }
    }
    if (!error) {
      await admin.from("profiles").update({ last_sign_in_at: new Date().toISOString() }).eq("id", profile.id)
    }
  } catch (error) {
    console.error("access login log failed:", error)
  }
  return { ok: true }
}

/** Writes a sign-out row when possible, then always clears the session. */
export async function recordAccessLogout(): Promise<{ ok: true }> {
  let supabase: Awaited<ReturnType<typeof createClient>> | null = null
  try {
    const current = await currentSessionAccess()
    supabase = current.supabase
    if (current.user && current.sessionId && current.profile) {
      const row = buildAccessEventInsert({
        event: "logout",
        sessionId: current.sessionId,
        profile: current.profile,
        organizationName: current.organizationName,
      })
      if (row) {
        const admin = createAdminClient()
        const { error } = await admin.from("access_events").insert(row)
        if (error && !isUniqueViolation(error)) {
          console.error("access logout log failed:", error)
        }
      }
    }
  } catch (error) {
    console.error("access logout log failed:", error)
  }

  try {
    const client = supabase ?? (await createClient())
    await client.auth.signOut()
  } catch (error) {
    console.error("access logout sign-out failed:", error)
  }
  return { ok: true }
}

export { anonymizeAccessEventsForUser }

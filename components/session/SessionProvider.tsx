"use client"

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react"

import {
  clearTabActiveOrgSlug,
  setTabActiveOrgSlug,
} from "@/lib/auth/tab-active-organization"
import { resetAdminPickerList } from "@/lib/data/admin-picker-list"
import { clearClientCaches, emitClientOrgChanged } from "@/lib/data/client-cache"
import { clientApiFetch } from "@/lib/data/client-api-fetch"
import { fetchJsonDeduped } from "@/lib/data/in-flight"
import type { UserRole } from "@/lib/db/types"
import { useSupabaseSession } from "@/lib/auth/use-supabase-session"
import { reportAccessLogin } from "@/lib/auth/report-access-login"
import { createClient, isBrowserSupabaseConfigured } from "@/lib/supabase/client"
import { useAsyncEffect } from "@/lib/react/use-async-effect"
import type { ActiveOrganization } from "@/hooks/useActiveOrganization"

export type SessionUser = {
  id: string
  email: string | null
  fullName: string | null
  avatarUrl: string | null
  /** The language saved on the profile (read from the same /api/auth/me answer). */
  preferredLocale: string | null
}

export type SessionReloadOptions = {
  /** When true, refresh session data without toggling `loading` (no header skeleton flash). */
  silent?: boolean
}

type SessionContextValue = {
  user: SessionUser | null
  role: UserRole | null
  organization: ActiveOrganization | null
  isAdminViewingClient: boolean
  needsClientSelection: boolean
  /** True after the first /api/auth/me (or confirmed no session) for this login. */
  sessionReady: boolean
  loading: boolean
  reload: (options?: SessionReloadOptions) => Promise<void>
  setActiveOrganization: (slug: string | null) => Promise<boolean>
  /** Optimistically patch the active organization in memory (e.g. logo backdrop) without a refetch. */
  patchOrganization: (patch: Partial<ActiveOrganization>) => void
}

const SessionContext = createContext<SessionContextValue | null>(null)

export function SessionProvider({ children }: { children: ReactNode }) {
  const { configured, isAuthenticated, loading: authLoading, user: authUser } =
    useSupabaseSession()
  const [user, setUser] = useState<SessionUser | null>(null)
  const [organization, setOrganization] = useState<ActiveOrganization | null>(null)
  const [role, setRole] = useState<UserRole | null>(null)
  const [isAdminViewingClient, setIsAdminViewingClient] = useState(false)
  const [loading, setLoading] = useState(false)
  const [sessionReady, setSessionReady] = useState(false)
  const sessionResolvedRef = useRef(false)
  /** Only the most recently started session fetch may write state (stale responses are dropped). */
  const reloadSeqRef = useRef(0)
  const reloadInFlightRef = useRef<Promise<void> | null>(null)

  useEffect(() => {
    if (!isBrowserSupabaseConfigured()) return
    const supabase = createClient()
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        sessionResolvedRef.current = false
        setSessionReady(false)
      }
    })
    return () => subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!configured || !isAuthenticated) return
    void reportAccessLogin()
  }, [configured, isAuthenticated, authUser?.id])

  const reload = useCallback(async (options?: SessionReloadOptions) => {
    if (reloadInFlightRef.current) {
      await reloadInFlightRef.current
      return
    }

    const run = (async () => {
    const seq = ++reloadSeqRef.current
    const isStale = () => seq !== reloadSeqRef.current

    if (!configured) {
      setLoading(false)
      return
    }

    const markSessionReady = () => {
      sessionResolvedRef.current = true
      setSessionReady(true)
    }

    const clearSessionState = () => {
      setUser(null)
      setOrganization(null)
      setRole(null)
      setIsAdminViewingClient(false)
      resetAdminPickerList()
    }

    type MePayload = {
      userId?: string | null
      email?: string | null
      fullName?: string | null
      avatarUrl?: string | null
      preferredLocale?: string | null
      role?: UserRole | null
      organization?: ActiveOrganization | null
      isAdminViewingClient?: boolean
    }

    const applyMePayload = (data: MePayload) => {
      const id = data.userId ?? authUser?.id ?? null
      setUser(
        id
          ? {
              id,
              email: data.email ?? authUser?.email ?? null,
              fullName: data.fullName ?? null,
              avatarUrl: data.avatarUrl ?? null,
              preferredLocale: data.preferredLocale ?? null,
            }
          : null
      )
      setRole(data.role ?? null)
      const org = data.organization ?? null
      setOrganization(
        org
          ? {
              ...org,
              logoBackground: org.logoBackground ?? "white",
              logoPadding: org.logoPadding ?? 2,
              logoRadius: org.logoRadius ?? 2,
              logoSize: org.logoSize ?? 2,
              logoOffsetY: org.logoOffsetY ?? 2,
              profileComplete: org.profileComplete ?? true,
              dashboardHiddenMetrics: org.dashboardHiddenMetrics ?? [],
              dashboardCplBasis: org.dashboardCplBasis ?? "leads",
              followUp: org.followUp ?? null,
            }
          : null
      )
      setIsAdminViewingClient(Boolean(data.isAdminViewingClient))
      markSessionReady()
      if (data.role === "censio_admin" && !data.organization) {
        clearClientCaches()
      }
    }

    if (!isAuthenticated) {
      if (!sessionResolvedRef.current) {
        clearSessionState()
        markSessionReady()
        setLoading(false)
        return
      }
      // Supabase can briefly report no user during refresh; confirm with the server before wiping CRM session.
      const verifyBackground = options?.silent ?? true
      let didSetLoading = false
      if (!verifyBackground) {
        setLoading(true)
        didSetLoading = true
      }
      try {
        const response = await clientApiFetch("/api/auth/me", {
          cache: "no-store",
        })
        if (isStale()) return
        if (response.status === 401 || response.status === 403) {
          clearSessionState()
          markSessionReady()
          return
        }
        if (!response.ok) return
        const data = (await response.json()) as MePayload
        if (isStale()) return
        applyMePayload(data)
      } finally {
        if (!isStale() || didSetLoading) {
          setLoading(false)
        }
      }
      return
    }

    const background = options?.silent ?? sessionResolvedRef.current
    let didSetLoading = false
    if (!background) {
      setLoading(true)
      didSetLoading = true
    }
    try {
      // Shared with the other components that read /api/auth/me at load: one request, not several.
      const result = await fetchJsonDeduped<MePayload>("/api/auth/me")
      if (isStale()) return
      if (!result.ok) {
        // A transient server error must not wipe a session we already resolved.
        if (result.status === 401 || result.status === 403 || !sessionResolvedRef.current) {
          clearSessionState()
          markSessionReady()
        }
        return
      }
      if (!result.data) return

      applyMePayload(result.data)
    } finally {
      // Latest fetch clears loading; stale fetches that turned loading on must not leave it stuck.
      if (!isStale() || didSetLoading) {
        setLoading(false)
      }
    }
    })()

    reloadInFlightRef.current = run
    try {
      await run
    } finally {
      if (reloadInFlightRef.current === run) reloadInFlightRef.current = null
    }
  }, [configured, isAuthenticated, authLoading, authUser?.email, authUser?.id])

  useAsyncEffect(() => {
    if (authLoading) return
    void reload()
  }, [authLoading, reload, isAuthenticated, authUser?.id])

  const setActiveOrganization = useCallback(
    async (slug: string | null) => {
      const normalized = slug?.trim() || null

      if (normalized && organization?.slug === normalized) {
        setIsAdminViewingClient(true)
        return true
      }

      // Drop in-flight /api/auth/me responses (e.g. right after login before the cookie clears).
      reloadSeqRef.current += 1

      clearClientCaches()

      if (normalized) setTabActiveOrgSlug(normalized)
      else clearTabActiveOrgSlug()

      const response = await clientApiFetch("/api/admin/active-organization", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug: normalized }),
      })

      // Client logins call this to drop a leftover admin cookie. The route is admin-only,
      // so a 403 must restore the session from /api/auth/me instead of leaving the client blank.
      if (!response.ok) {
        await reload({ silent: true })
        return false
      }

      const data = (await response.json()) as {
        organization?: {
          id: string
          slug: string
          name: string
          demoMode: boolean
        } | null
      }

      if (data.organization) {
        setOrganization({
          id: data.organization.id,
          slug: data.organization.slug,
          name: data.organization.name,
          demoMode: data.organization.demoMode,
          logoUrl: organization?.slug === data.organization.slug ? organization.logoUrl : null,
          logoBackground:
            organization?.slug === data.organization.slug
              ? (organization.logoBackground ?? "white")
              : "white",
          logoPadding:
            organization?.slug === data.organization.slug ? (organization.logoPadding ?? 2) : 2,
          logoRadius:
            organization?.slug === data.organization.slug ? (organization.logoRadius ?? 2) : 2,
          logoSize:
            organization?.slug === data.organization.slug ? (organization.logoSize ?? 2) : 2,
          logoOffsetY:
            organization?.slug === data.organization.slug ? (organization.logoOffsetY ?? 2) : 2,
          profileComplete:
            organization?.slug === data.organization.slug
              ? (organization.profileComplete ?? true)
              : true,
          // The silent reload below fills in the real value for a newly picked client.
          hvidbjergPartner:
            organization?.slug === data.organization.slug
              ? (organization.hvidbjergPartner ?? false)
              : false,
          dashboardHiddenMetrics:
            organization?.slug === data.organization.slug
              ? (organization.dashboardHiddenMetrics ?? [])
              : [],
          dashboardCplBasis:
            organization?.slug === data.organization.slug
              ? (organization.dashboardCplBasis ?? "leads")
              : "leads",
          followUp:
            organization?.slug === data.organization.slug ? (organization.followUp ?? null) : null,
        })
        setIsAdminViewingClient(true)
      } else if (!normalized) {
        setOrganization(null)
        setIsAdminViewingClient(false)
      }

      void reload({ silent: true })
      emitClientOrgChanged()
      return true
    },
    [organization, reload]
  )

  const patchOrganization = useCallback((patch: Partial<ActiveOrganization>) => {
    setOrganization((current) => (current ? { ...current, ...patch } : current))
  }, [])

  const needsClientSelection = role === "censio_admin" && !organization

  const value = useMemo(
    (): SessionContextValue => ({
      user,
      role,
      organization,
      isAdminViewingClient,
      needsClientSelection,
      sessionReady,
      loading: loading || (authLoading && !sessionReady),
      reload,
      setActiveOrganization,
      patchOrganization,
    }),
    [
      user,
      role,
      organization,
      isAdminViewingClient,
      needsClientSelection,
      sessionReady,
      loading,
      authLoading,
      reload,
      setActiveOrganization,
      patchOrganization,
    ]
  )

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
}

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext)
  if (!ctx) {
    throw new Error("useSession must be used inside SessionProvider")
  }
  return ctx
}

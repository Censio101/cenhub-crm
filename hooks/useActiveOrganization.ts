"use client"

import { useSession, type SessionReloadOptions } from "@/components/session/SessionProvider"
import type { UserRole } from "@/lib/db/types"
import type { ClientFollowUp } from "@/lib/follow-up/settings"
import type { OrganizationLogoBackground } from "@/lib/organization-logo"
import type { MetricId } from "@/lib/performance/types"
import type { CplBasis } from "@/lib/performance/visible-metrics"

export type ActiveOrganization = {
  id: string
  slug: string
  name: string
  demoMode: boolean
  logoUrl: string | null
  logoBackground: OrganizationLogoBackground
  /** Logo chip padding, corner radius, and menu vertical offset — steps 0 to 4. */
  logoPadding: number
  logoRadius: number
  logoSize: number
  logoOffsetY: number
  profileComplete: boolean
  hvidbjergPartner: boolean
  /** Dashboard KPI metrics a Censio admin has hidden for this client. */
  dashboardHiddenMetrics: MetricId[]
  /** `qualified`: the cost-per-lead card counts qualified leads only (CPQL). */
  dashboardCplBasis: CplBasis
  /** Time in status and the Follow-up page. Null when switched off for this client. */
  followUp: ClientFollowUp | null
}

type ActiveOrganizationState = {
  organization: ActiveOrganization | null
  role: UserRole | null
  isAdminViewingClient: boolean
  needsClientSelection: boolean
  sessionReady: boolean
  loading: boolean
  setActiveOrganization: (slug: string | null) => Promise<boolean>
  reload: (options?: SessionReloadOptions) => Promise<void>
  patchOrganization: (patch: Partial<ActiveOrganization>) => void
}

export function useActiveOrganization(): ActiveOrganizationState {
  const ctx = useSession()
  return {
    organization: ctx.organization,
    role: ctx.role,
    isAdminViewingClient: ctx.isAdminViewingClient,
    needsClientSelection: ctx.needsClientSelection,
    sessionReady: ctx.sessionReady,
    loading: ctx.loading,
    setActiveOrganization: ctx.setActiveOrganization,
    reload: ctx.reload,
    patchOrganization: ctx.patchOrganization,
  }
}

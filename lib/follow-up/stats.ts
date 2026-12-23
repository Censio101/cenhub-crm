import type { SupabaseClient } from "@supabase/supabase-js"

import type { OverdueLead } from "@/lib/follow-up/overdue-leads"
import type { LeadStatusId } from "@/lib/leads"

const PERIOD_DAYS = 90
/** Fewer won or lost leads than this says nothing, so the comparison stays hidden. */
export const MIN_LEADS_TO_COMPARE = 10

type FirstCall = { leads: number; seconds: number | null }

export type FollowUpStats = {
  /** Average length of finished periods. A status nobody finished is missing. */
  statusSeconds: Partial<Record<LeadStatusId, number>>
  /** Average over every finished period, whatever its status. */
  stepAverageSeconds: number | null
  firstCallMedianSeconds: number | null
  wonAverageSeconds: number | null
  wonFirstCall: FirstCall
  lostFirstCall: FirstCall
}

export type FollowUpPageData = {
  overdueCount: number
  /** The first few, most over the limit first. */
  overdue: OverdueLead[]
  stats: FollowUpStats
}

export async function loadFollowUpStats(
  admin: SupabaseClient,
  organizationId: string,
  now: number
): Promise<FollowUpStats> {
  const { data, error } = await admin.rpc("follow_up_stats", {
    p_organization_id: organizationId,
    p_since: new Date(now - PERIOD_DAYS * 86_400_000).toISOString(),
  })
  if (error) throw error
  return data as FollowUpStats
}

/** Average time to the first call for won and lost leads, or null while there are too few. */
export function compareFirstCalls(
  stats: FollowUpStats
): { won: number; lost: number; wonSooner: boolean } | null {
  const { wonFirstCall, lostFirstCall } = stats
  if (
    wonFirstCall.leads < MIN_LEADS_TO_COMPARE ||
    lostFirstCall.leads < MIN_LEADS_TO_COMPARE ||
    wonFirstCall.seconds === null ||
    lostFirstCall.seconds === null
  ) {
    return null
  }
  return {
    won: wonFirstCall.seconds,
    lost: lostFirstCall.seconds,
    wonSooner: wonFirstCall.seconds < lostFirstCall.seconds,
  }
}

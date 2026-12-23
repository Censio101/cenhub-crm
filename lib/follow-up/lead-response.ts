import type { SupabaseClient } from "@supabase/supabase-js"

import { loadFollowUpSettings } from "@/lib/follow-up/settings-store"
import type { Lead } from "@/lib/leads"

/**
 * Whether this client's leads are sent with their status time. A problem reading the setting must
 * never stop leads from loading or saving, so it then counts as off.
 */
export async function sendsStatusTime(
  admin: SupabaseClient,
  organizationId: string
): Promise<boolean> {
  try {
    return (await loadFollowUpSettings(admin, organizationId)).showTimeInStatus
  } catch (error) {
    console.error("follow-up settings failed:", error)
    return false
  }
}

/** Leaves the status time out of a lead for clients with the feature off. */
export function withStatusTime(lead: Lead, enabled: boolean): Lead {
  if (enabled) return lead
  const rest = { ...lead }
  delete rest.statusChangedAt
  return rest
}

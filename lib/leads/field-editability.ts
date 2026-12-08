import type { LeadPatch } from "@/lib/db/lead-mapper"
import { isLeadFieldLocked } from "@/lib/db/lead-mapper"
import type { Lead } from "@/lib/leads"
import { leadFieldHasValue } from "@/lib/leads/lead-field-values"

export { leadFieldHasValue } from "@/lib/leads/lead-field-values"

/**
 * Sheet and edit dialog: each field stands on its own.
 * A Meta-ingested field with no value stays locked. A filled value can be edited.
 * Company does not depend on B2B or B2C.
 */
export function isLeadFieldEditableInCrm(lead: Lead, field: keyof LeadPatch): boolean {
  if (isLeadFieldLocked(lead, field)) {
    return leadFieldHasValue(lead, field)
  }

  return true
}

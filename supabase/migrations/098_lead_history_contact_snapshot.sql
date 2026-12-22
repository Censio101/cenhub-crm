-- Keep the lead's name, email and phone on each history row, so a deleted lead can still be
-- identified after it is gone. Existing rows are filled in from the lead while it still exists.

alter table public.lead_audit_events
  add column if not exists lead_email text,
  add column if not exists lead_phone text;

-- Fill in the contact details once, during this migration only. The read-only trigger comes
-- back straight after, so no history row can be edited again later.
alter table public.lead_audit_events disable trigger lead_audit_events_no_update;

update public.lead_audit_events as event
set lead_name = coalesce(event.lead_name, nullif(trim(lead.full_name), '')),
    lead_email = nullif(trim(lead.email), ''),
    lead_phone = nullif(trim(lead.phone), '')
from public.leads as lead
where lead.id = event.lead_id;

alter table public.lead_audit_events enable trigger lead_audit_events_no_update;

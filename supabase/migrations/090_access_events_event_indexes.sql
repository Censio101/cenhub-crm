-- Filtered access-log lists always include event plus a time window.
create index if not exists access_events_org_event_created_idx
  on public.access_events (organization_id, event, created_at desc);

create index if not exists access_events_role_event_created_idx
  on public.access_events (role, event, created_at desc);

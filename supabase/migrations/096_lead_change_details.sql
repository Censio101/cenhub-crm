-- Per-user lead history: who changed a lead, when, and the old and new value of each field.
-- Rows stay append-only. Only Censio admins and the server read or write the log.

alter table public.lead_audit_events
  add column if not exists changes jsonb,
  add column if not exists actor_name text,
  add column if not exists actor_email text,
  add column if not exists lead_name text;

create index if not exists lead_audit_events_org_actor_created_idx
  on public.lead_audit_events (organization_id, actor_user_id, created_at desc);

-- History rows are never edited. Deleting stays possible for the cascade when a client is removed.
create or replace function public.lead_audit_events_block_update()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  raise exception 'Lead history rows cannot be changed' using errcode = '42501';
end;
$$;

drop trigger if exists lead_audit_events_no_update on public.lead_audit_events;
create trigger lead_audit_events_no_update
  before update on public.lead_audit_events
  for each row execute function public.lead_audit_events_block_update();

-- Clients could read their organization's rows and insert their own. The server now writes
-- every row with the service role, and only Censio admins read the log.
drop policy if exists lead_audit_events_select on public.lead_audit_events;
drop policy if exists lead_audit_events_insert on public.lead_audit_events;

create policy lead_audit_events_select on public.lead_audit_events
  for select using (public.is_censio_admin());

revoke insert, update, delete on table public.lead_audit_events from anon, authenticated;

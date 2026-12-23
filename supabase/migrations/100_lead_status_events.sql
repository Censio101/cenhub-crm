-- How long a lead has been in its status, and every status change from now on.
--
-- Saved by triggers, in the same transaction as the lead, for every client. No code path can skip
-- it, and a signed-in user can neither write an event nor change a time.

-- now() is read once here, so existing leads all get the migration time without being rewritten
-- (updated_at stays as it is, and open sheets do not reload).
alter table public.leads
  add column if not exists status_changed_at timestamptz not null default now();

create index if not exists leads_org_status_changed_idx
  on public.leads (organization_id, status, status_changed_at);

create table if not exists public.lead_status_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  lead_id uuid not null references public.leads (id) on delete cascade,
  -- Null on a lead's first row.
  from_status text,
  to_status text not null,
  changed_at timestamptz not null default now(),
  -- Null for automatic changes.
  changed_by uuid references auth.users (id) on delete set null,
  -- baseline: tracking started here, but the lead is older, so its real start is unknown.
  source text not null check (source in ('user', 'import', 'webhook', 'sync', 'baseline')),
  -- Set when a wrong click is undone. Voided rows are ignored everywhere.
  voided_at timestamptz,
  -- The won date a lead had when it left Won, so undoing that brings the date back.
  from_won_date date
);

create index if not exists lead_status_events_lead_idx
  on public.lead_status_events (lead_id, changed_at);
create index if not exists lead_status_events_org_changed_idx
  on public.lead_status_events (organization_id, changed_at);
create index if not exists lead_status_events_org_status_idx
  on public.lead_status_events (organization_id, to_status, changed_at);

alter table public.lead_status_events enable row level security;
revoke all on table public.lead_status_events from public, anon, authenticated;
grant all on table public.lead_status_events to service_role;

create or replace function public.leads_track_status_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  last_event public.lead_status_events%rowtype;
  previous_time timestamptz;
begin
  -- Only a status change moves the time. This also ignores a time sent by a client.
  if new.status is not distinct from old.status then
    new.status_changed_at := old.status_changed_at;
    return new;
  end if;

  select * into last_event
  from public.lead_status_events
  where lead_id = old.id and voided_at is null
  order by changed_at desc
  limit 1;

  -- Back to the previous status within 5 minutes is a wrong click: forget it, restore the time.
  if last_event.from_status = new.status
     and last_event.to_status = old.status
     and last_event.changed_at > now() - interval '5 minutes' then
    update public.lead_status_events set voided_at = now() where id = last_event.id;

    select changed_at into previous_time
    from public.lead_status_events
    where lead_id = old.id and voided_at is null
    order by changed_at desc
    limit 1;

    new.status_changed_at := coalesce(previous_time, old.created_at);
    if new.status = 'won' and last_event.from_won_date is not null then
      new.won_date := last_event.from_won_date;
    end if;
    return new;
  end if;

  new.status_changed_at := now();
  insert into public.lead_status_events
    (organization_id, lead_id, from_status, to_status, changed_at, changed_by, source, from_won_date)
  values (
    new.organization_id,
    new.id,
    old.status,
    new.status,
    new.status_changed_at,
    auth.uid(),
    case when auth.uid() is null then 'sync' else 'user' end,
    case when old.status = 'won' then old.won_date end
  );
  return new;
end;
$$;

create or replace function public.leads_track_status_insert_time()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.status_changed_at := now();
  return new;
end;
$$;

create or replace function public.leads_track_status_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  -- A lead without a time counts as arriving at the end of that day.
  arrived_at timestamptz :=
    (new.lead_date + coalesce(new.lead_time, '23:59')::time) at time zone 'Europe/Copenhagen';
begin
  insert into public.lead_status_events
    (organization_id, lead_id, from_status, to_status, changed_at, changed_by, source)
  values (
    new.organization_id,
    new.id,
    null,
    new.status,
    new.status_changed_at,
    auth.uid(),
    case
      -- Entered more than a day late (imports, old Meta leads): the real start is unknown.
      when arrived_at < now() - interval '1 day' then 'baseline'
      when new.import_id is not null then 'import'
      when auth.uid() is not null then 'user'
      when new.lead_funnel_id is not null then 'webhook'
      else 'sync'
    end
  );
  return null;
end;
$$;

revoke execute on function public.leads_track_status_update() from public, anon, authenticated;
revoke execute on function public.leads_track_status_insert_time() from public, anon, authenticated;
revoke execute on function public.leads_track_status_insert() from public, anon, authenticated;

drop trigger if exists leads_track_status_update on public.leads;
create trigger leads_track_status_update
  before update on public.leads
  for each row execute function public.leads_track_status_update();

drop trigger if exists leads_track_status_insert_time on public.leads;
create trigger leads_track_status_insert_time
  before insert on public.leads
  for each row execute function public.leads_track_status_insert_time();

drop trigger if exists leads_track_status_insert on public.leads;
create trigger leads_track_status_insert
  after insert on public.leads
  for each row execute function public.leads_track_status_insert();

-- One "tracking started" row for each existing lead. Old changes were never saved.
insert into public.lead_status_events
  (organization_id, lead_id, from_status, to_status, changed_at, source)
select lead.organization_id, lead.id, null, lead.status, lead.status_changed_at, 'baseline'
from public.leads as lead
where not exists (
  select 1 from public.lead_status_events as event where event.lead_id = lead.id
);

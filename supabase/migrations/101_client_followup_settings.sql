-- Per-client switches for time in status, the Follow-up page and reminder emails.
-- Only the server reads and writes them. Default limits live in lib/follow-up/rules.ts.

create table if not exists public.client_followup_settings (
  organization_id uuid primary key references public.organizations (id) on delete cascade,
  show_time_in_status boolean not null default true,
  show_followup_page boolean not null default true,
  reminder_enabled boolean not null default false,
  reminder_recipients text[] not null default '{}',
  -- Whole hour, Europe/Copenhagen.
  reminder_hour smallint not null default 8 check (reminder_hour between 0 and 23),
  -- Hours per status, null inside means never. Null here means the default limits.
  limits jsonb,
  counting_from timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.client_followup_settings enable row level security;
revoke all on table public.client_followup_settings from public, anon, authenticated;
grant all on table public.client_followup_settings to service_role;

-- Existing clients start with everything off.
insert into public.client_followup_settings
  (organization_id, show_time_in_status, show_followup_page)
select id, false, false from public.organizations
on conflict (organization_id) do nothing;

-- New clients start with time in status and the page on, whichever way they are created.
create or replace function public.create_client_followup_settings()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.client_followup_settings (organization_id, counting_from)
  values (new.id, now())
  on conflict (organization_id) do nothing;
  return null;
end;
$$;

revoke execute on function public.create_client_followup_settings() from public, anon, authenticated;

drop trigger if exists organizations_create_followup_settings on public.organizations;
create trigger organizations_create_followup_settings
  after insert on public.organizations
  for each row execute function public.create_client_followup_settings();

-- Averages for the Follow-up page, in seconds. A step counts on the day it was finished.
-- Voided events are ignored everywhere. Time that started from a baseline event has no known
-- start, so it is left out.
create or replace function public.follow_up_stats(p_organization_id uuid, p_since timestamptz)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with steps as (
    select
      event.lead_id,
      event.to_status,
      event.source,
      event.changed_at,
      lead_row.status as current_status,
      row_number() over by_lead as step_no,
      lead(event.changed_at) over by_lead as ended_at,
      lead(event.to_status) over by_lead as next_status,
      first_value(event.source) over by_lead as first_source,
      first_value(event.changed_at) over by_lead as came_in_at
    from public.lead_status_events as event
    join public.leads as lead_row on lead_row.id = event.lead_id
    where event.organization_id = p_organization_id
      and event.voided_at is null
      and lead_row.deleted_at is null
    window by_lead as (partition by event.lead_id order by event.changed_at, event.id)
  ),
  status_times as (
    select to_status, avg(extract(epoch from ended_at - changed_at)) as seconds
    from steps
    where ended_at >= p_since
      and source <> 'baseline'
      and to_status not in ('won', 'lost', 'not_qualified')
    group by to_status
  ),
  -- From when the lead came in until it first left New. Leads that went straight to Lost or
  -- Not qualified were never called.
  first_calls as (
    select current_status, extract(epoch from ended_at - came_in_at) as seconds
    from steps
    where step_no = 1
      and first_source <> 'baseline'
      and to_status = 'new_waiting_call'
      and next_status not in ('lost', 'not_qualified')
      and ended_at >= p_since
  ),
  won_leads as (
    select extract(epoch from max(changed_at) - min(came_in_at)) as seconds
    from steps
    where to_status = 'won' and current_status = 'won' and first_source <> 'baseline' and step_no > 1
    group by lead_id
    having max(changed_at) >= p_since
  )
  select jsonb_build_object(
    'statusSeconds', coalesce((select jsonb_object_agg(to_status, seconds) from status_times), '{}'::jsonb),
    'firstCallMedianSeconds', (select percentile_cont(0.5) within group (order by seconds) from first_calls),
    'wonAverageSeconds', (select avg(seconds) from won_leads),
    'wonFirstCall', (select jsonb_build_object('leads', count(*), 'seconds', avg(seconds)) from first_calls where current_status = 'won'),
    'lostFirstCall', (select jsonb_build_object('leads', count(*), 'seconds', avg(seconds)) from first_calls where current_status = 'lost')
  );
$$;

revoke execute on function public.follow_up_stats(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.follow_up_stats(uuid, timestamptz) to service_role;

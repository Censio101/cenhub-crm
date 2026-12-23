-- Adds stepAverageSeconds to the Follow-up page numbers: the average over every finished step,
-- whatever its status. Everything else is the same as in migration 101.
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
  finished_steps as (
    select to_status, extract(epoch from ended_at - changed_at) as seconds
    from steps
    where ended_at >= p_since
      and source <> 'baseline'
      and to_status not in ('won', 'lost', 'not_qualified')
  ),
  status_times as (
    select to_status, avg(seconds) as seconds from finished_steps group by to_status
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
    'stepAverageSeconds', (select avg(seconds) from finished_steps),
    'firstCallMedianSeconds', (select percentile_cont(0.5) within group (order by seconds) from first_calls),
    'wonAverageSeconds', (select avg(seconds) from won_leads),
    'wonFirstCall', (select jsonb_build_object('leads', count(*), 'seconds', avg(seconds)) from first_calls where current_status = 'won'),
    'lostFirstCall', (select jsonb_build_object('leads', count(*), 'seconds', avg(seconds)) from first_calls where current_status = 'lost')
  );
$$;

revoke execute on function public.follow_up_stats(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.follow_up_stats(uuid, timestamptz) to service_role;

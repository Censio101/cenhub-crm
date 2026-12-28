-- Welcome email to new leads: per-client settings, a send log that allows one email per lead, and
-- a kind on the existing email history. Off for every client until a Censio admin switches it on.

create table public.organization_lead_welcome_settings (
  organization_id uuid primary key references public.organizations (id) on delete cascade,
  enabled boolean not null default false,
  -- Last time it was switched on. Leads that came in before this never get the email.
  enabled_at timestamptz,
  -- Null means the client's name and contact email.
  sender_name text,
  reply_to text,
  subject text,
  -- Structured message (see lib/email/lead-welcome-email.ts), never raw HTML.
  body jsonb,
  show_logo boolean not null default true,
  funnel_ids uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger organization_lead_welcome_settings_updated_at
  before update on public.organization_lead_welcome_settings
  for each row execute function public.set_updated_at();

alter table public.organization_lead_welcome_settings enable row level security;
revoke all on table public.organization_lead_welcome_settings from public, anon, authenticated;
grant all on table public.organization_lead_welcome_settings to service_role;

-- One row per lead, claimed before sending. The email history is trimmed after 7 days, so it
-- cannot be used to decide whether a lead already got the email.
create table public.lead_welcome_sends (
  lead_id uuid primary key references public.leads (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  email text not null,
  created_at timestamptz not null default now()
);

create index lead_welcome_sends_org_email_idx
  on public.lead_welcome_sends (organization_id, email, created_at desc);

alter table public.lead_welcome_sends enable row level security;
revoke all on table public.lead_welcome_sends from public, anon, authenticated;
grant all on table public.lead_welcome_sends to service_role;

-- Returns 'claimed' when the email may be sent, otherwise the reason it may not. The lock makes
-- two requests with the same address wait for each other.
create or replace function public.claim_lead_welcome_send(
  p_organization_id uuid,
  p_lead_id uuid,
  p_email text
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text := lower(trim(p_email));
begin
  perform pg_advisory_xact_lock(hashtextextended(p_organization_id::text || ':' || v_email, 0));

  if not exists (
    select 1
    from public.leads as lead_row
    join public.organization_lead_welcome_settings as settings
      on settings.organization_id = lead_row.organization_id
    where lead_row.id = p_lead_id
      and lead_row.organization_id = p_organization_id
      and lead_row.deleted_at is null
      and lead_row.source <> 'import'
      and settings.enabled
      and lead_row.created_at >= settings.enabled_at
  ) then
    return 'not_new';
  end if;

  if exists (select 1 from public.lead_welcome_sends where lead_id = p_lead_id) then
    return 'already_sent';
  end if;

  if exists (
    select 1 from public.lead_welcome_sends
    where organization_id = p_organization_id
      and email = v_email
      and created_at > now() - interval '24 hours'
  ) then
    return 'recent_email';
  end if;

  insert into public.lead_welcome_sends (lead_id, organization_id, email)
  values (p_lead_id, p_organization_id, v_email)
  on conflict (lead_id) do nothing;
  return case when found then 'claimed' else 'already_sent' end;
end;
$$;

revoke execute on function public.claim_lead_welcome_send(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.claim_lead_welcome_send(uuid, uuid, text) to service_role;

-- 'client': the new-lead notification. 'lead': the welcome email.
alter table public.organization_lead_notify_deliveries
  add column kind text not null default 'client' check (kind in ('client', 'lead'));

-- Successful sign-in and sign-out history for Censio admins.
-- No policies: only the service role reads or writes this log.
-- Event rows are kept for 90 days. profiles.last_sign_in_at is not purged.

alter table public.profiles
  add column if not exists last_sign_in_at timestamptz;

-- A client must not set their own last sign-in time.
create or replace function public.protect_profile_privileges()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or public.is_censio_admin() then
    return new;
  end if;

  if new.id is distinct from old.id
     or new.role is distinct from old.role
     or new.organization_id is distinct from old.organization_id
     or new.email is distinct from old.email
     or new.last_sign_in_at is distinct from old.last_sign_in_at then
    raise exception 'Changing role, organization, email, or last sign-in on a profile is not allowed'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

create table if not exists public.access_events (
  id uuid primary key default gen_random_uuid(),
  event text not null check (event in ('login', 'logout')),
  session_id text not null,
  user_id uuid references auth.users (id) on delete set null,
  email text,
  full_name text,
  role text not null check (role in ('censio_admin', 'client_admin', 'client_user')),
  organization_id uuid references public.organizations (id) on delete set null,
  organization_name text,
  created_at timestamptz not null default now(),
  unique (session_id, event)
);

create index if not exists access_events_org_created_idx
  on public.access_events (organization_id, created_at desc);

create index if not exists access_events_role_created_idx
  on public.access_events (role, created_at desc);

alter table public.access_events enable row level security;

revoke all on table public.access_events from public, anon, authenticated;
grant all on table public.access_events to service_role;

create or replace function public.purge_access_events(retention_days integer default 90)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  cutoff timestamptz := now() - make_interval(days => greatest(retention_days, 1));
  deleted_rows bigint;
begin
  delete from public.access_events where created_at < cutoff;
  get diagnostics deleted_rows = row_count;
  return jsonb_build_object('deletedRows', deleted_rows, 'cutoff', cutoff);
end;
$$;

revoke execute on function public.purge_access_events(integer) from public, anon, authenticated;
grant execute on function public.purge_access_events(integer) to service_role;

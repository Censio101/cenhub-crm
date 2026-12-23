-- One row per client and Danish day. The row is claimed before anything is sent, so running the
-- reminder job again on the same day can never send a second email.
create table if not exists public.followup_reminder_log (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  sent_on date not null,
  status text not null default 'claimed' check (status in ('claimed', 'sent', 'nothing_due', 'failed')),
  lead_count integer not null default 0,
  recipient_count integer not null default 0,
  created_at timestamptz not null default now(),
  primary key (organization_id, sent_on)
);

alter table public.followup_reminder_log enable row level security;
revoke all on table public.followup_reminder_log from public, anon, authenticated;
grant all on table public.followup_reminder_log to service_role;

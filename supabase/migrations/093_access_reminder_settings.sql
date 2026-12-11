-- Workspace-wide login and invitation reminder policy (singleton row).

alter table public.censio_workspace_settings
  add column if not exists access_reminders_enabled boolean not null default true,
  add column if not exists login_reminder_days integer not null default 2,
  add column if not exists invite_reminder_days integer not null default 1,
  add column if not exists invite_lifetime_days integer not null default 2,
  add column if not exists access_reminders_eligible_after timestamptz;

update public.censio_workspace_settings
set access_reminders_eligible_after = now()
where id = 'default'
  and access_reminders_eligible_after is null;

alter table public.censio_workspace_settings
  alter column access_reminders_eligible_after set not null,
  alter column access_reminders_eligible_after set default now();

alter table public.censio_workspace_settings
  drop constraint if exists censio_workspace_settings_login_reminder_days_check;

alter table public.censio_workspace_settings
  add constraint censio_workspace_settings_login_reminder_days_check
  check (login_reminder_days >= 1);

alter table public.censio_workspace_settings
  drop constraint if exists censio_workspace_settings_invite_reminder_days_check;

alter table public.censio_workspace_settings
  add constraint censio_workspace_settings_invite_reminder_days_check
  check (invite_reminder_days >= 1);

alter table public.censio_workspace_settings
  drop constraint if exists censio_workspace_settings_invite_lifetime_days_check;

alter table public.censio_workspace_settings
  add constraint censio_workspace_settings_invite_lifetime_days_check
  check (invite_lifetime_days >= 2);

alter table public.censio_workspace_settings
  drop constraint if exists censio_workspace_settings_invite_reminder_before_expiry_check;

alter table public.censio_workspace_settings
  add constraint censio_workspace_settings_invite_reminder_before_expiry_check
  check (invite_reminder_days < invite_lifetime_days);

comment on column public.censio_workspace_settings.access_reminders_eligible_after is
  'Users created or re-invited before this moment never receive automatic access reminders.';
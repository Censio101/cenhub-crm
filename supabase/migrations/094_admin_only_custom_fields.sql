-- Custom fields can be admin-only: Censio admins see the column, clients never do.
-- Chosen when a field is created. It may later be opened to clients (true -> false),
-- but a visible field can never become admin-only.

alter table public.lead_sheet_custom_fields
  add column if not exists admin_only boolean not null default false;

-- The Google Ads source fields were admin-only by name; keep them that way.
update public.lead_sheet_custom_fields
set admin_only = true
where field_key in ('source', 'campaign', 'keyword')
  and admin_only = false;

create or replace function public.lead_sheet_custom_fields_admin_only_one_way()
returns trigger
language plpgsql
as $$
begin
  if new.admin_only and not old.admin_only then
    raise exception 'A visible field cannot become admin-only. Create a new admin-only field instead.';
  end if;
  return new;
end;
$$;

drop trigger if exists lead_sheet_custom_fields_admin_only_one_way
  on public.lead_sheet_custom_fields;

create trigger lead_sheet_custom_fields_admin_only_one_way
  before update of admin_only on public.lead_sheet_custom_fields
  for each row execute function public.lead_sheet_custom_fields_admin_only_one_way();

comment on column public.lead_sheet_custom_fields.admin_only is
  'Only Censio admins see this column and its values. Set at creation; may only change from true to false.';

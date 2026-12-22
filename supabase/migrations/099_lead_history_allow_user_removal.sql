-- Removing a user or a lead clears its id on the history rows ("on delete set null"). 097 only
-- let lead_id be cleared, so a user with history could not be removed. Allow either id to be
-- cleared, as long as nothing else on the row changes. Every other edit stays blocked.

create or replace function public.lead_audit_events_block_update()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if (new.lead_id is null or new.lead_id is not distinct from old.lead_id)
     and (new.actor_user_id is null or new.actor_user_id is not distinct from old.actor_user_id)
     and (to_jsonb(new) - 'lead_id' - 'actor_user_id') = (to_jsonb(old) - 'lead_id' - 'actor_user_id') then
    return new;
  end if;

  raise exception 'Lead history rows cannot be changed' using errcode = '42501';
end;
$$;

-- 096 left these on the table. Row level security does not cover truncate.
revoke truncate, references, trigger on table public.lead_audit_events from anon, authenticated;

-- Rows written before 096 have the user's id but not their name, so they would lose the person
-- when that user is removed. Fill the name in once, while the profile still exists.
alter table public.lead_audit_events disable trigger lead_audit_events_no_update;

update public.lead_audit_events as event
set actor_name = nullif(trim(profile.full_name), ''),
    actor_email = nullif(trim(profile.email), '')
from public.profiles as profile
where profile.id = event.actor_user_id
  and event.actor_name is null
  and event.actor_email is null;

alter table public.lead_audit_events enable trigger lead_audit_events_no_update;

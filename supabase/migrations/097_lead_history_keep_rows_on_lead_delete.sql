-- 096 made lead history rows read-only, but lead_audit_events.lead_id is "on delete set null".
-- A permanent lead delete (bulk delete, import undo) needs that one change to go through,
-- otherwise the delete fails. Every other change to a history row stays blocked.

create or replace function public.lead_audit_events_block_update()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.lead_id is null
     and old.lead_id is not null
     and (to_jsonb(new) - 'lead_id') = (to_jsonb(old) - 'lead_id') then
    return new;
  end if;

  raise exception 'Lead history rows cannot be changed' using errcode = '42501';
end;
$$;

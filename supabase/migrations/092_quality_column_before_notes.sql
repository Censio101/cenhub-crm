-- Every template keeps one Quality dropdown (Lav / Mellem / Høj) immediately before Notes.
-- Sheets that already have a quality or kvalitet column are left as they are.

insert into public.lead_sheet_custom_fields (field_key, label, field_type, config, required)
values (
  'quality',
  'Quality',
  'select',
  '{"options":["Lav","Mellem","Høj"]}'::jsonb,
  false
)
on conflict (field_key) do nothing;

-- Make room immediately in front of Notes, then insert Quality there.
with notes_at as (
  select c.template_id, c.sort_index
  from public.lead_sheet_template_columns c
  join public.lead_sheet_custom_fields cf on cf.id = c.custom_field_id
  where c.kind = 'custom'
    and (
      lower(cf.field_key) in ('note', 'notes', 'notat')
      or lower(cf.field_key) like 'notes\_%' escape '\'
      or lower(trim(cf.label)) in ('note', 'notes', 'notat')
    )
),
needs_quality as (
  select n.template_id, min(n.sort_index) as sort_index
  from notes_at n
  where not exists (
    select 1
    from public.lead_sheet_template_columns c
    join public.lead_sheet_custom_fields cf on cf.id = c.custom_field_id
    where c.template_id = n.template_id
      and c.kind = 'custom'
      and (
        lower(cf.field_key) in ('quality', 'kvalitet')
        or lower(trim(cf.label)) in ('quality', 'kvalitet')
      )
  )
  group by n.template_id
)
update public.lead_sheet_template_columns c
set sort_index = c.sort_index + 1
from needs_quality q
where c.template_id = q.template_id
  and c.sort_index >= q.sort_index;

insert into public.lead_sheet_template_columns (template_id, sort_index, kind, custom_field_id)
select
  q.template_id,
  q.sort_index,
  'custom',
  f.id
from (
  select n.template_id, min(n.sort_index) - 1 as sort_index
  from public.lead_sheet_template_columns n
  join public.lead_sheet_custom_fields cf on cf.id = n.custom_field_id
  where n.kind = 'custom'
    and (
      lower(cf.field_key) in ('note', 'notes', 'notat')
      or lower(cf.field_key) like 'notes\_%' escape '\'
      or lower(trim(cf.label)) in ('note', 'notes', 'notat')
    )
  group by n.template_id
) q
cross join public.lead_sheet_custom_fields f
where f.field_key = 'quality'
  and not exists (
    select 1
    from public.lead_sheet_template_columns c
    join public.lead_sheet_custom_fields cf on cf.id = c.custom_field_id
    where c.template_id = q.template_id
      and c.kind = 'custom'
      and (
        lower(cf.field_key) in ('quality', 'kvalitet')
        or lower(trim(cf.label)) in ('quality', 'kvalitet')
      )
  );

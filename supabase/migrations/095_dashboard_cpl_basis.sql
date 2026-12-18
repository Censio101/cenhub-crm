-- Which leads the dashboard CPL divides ad spend by: all leads (default) or only qualified
-- leads (Waiting on client, Client waiting on us, Awaiting proposal, Proposal sent, Won).
alter table public.organizations
  add column if not exists dashboard_cpl_basis text not null default 'leads';

alter table public.organizations
  drop constraint if exists organizations_dashboard_cpl_basis_check;

alter table public.organizations
  add constraint organizations_dashboard_cpl_basis_check
  check (dashboard_cpl_basis in ('leads', 'qualified'));

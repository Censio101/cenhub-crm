# GDPR / processor notes (outline)

Legal review required. This is an engineering checklist, not legal advice.

## Roles

- **Censio** — typically processor for client lead data; controller for onboarding/applicant data and staff accounts.
- **Clients** — controllers for their end-customer (lead) data.

## Subprocessors (document in client DPA)

| Vendor | Purpose |
|--------|---------|
| Supabase | Postgres, auth, storage |
| Vercel | Hosting, cron |
| Mailgun | Transactional email |
| Meta | Lead Ads, ads metrics (client-configured) |

## Data categories

Lead PII (name, email, phone, address, custom fields), usage logs (`auth_request_log`, `lead_audit_events`), Meta sync logs.

## Retention

| Data | Retention |
|------|-----------|
| `auth_request_log` | 30 days (cron purge) |
| Meta sync logs | per migration 009 (default 3 days purge function) |
| Leads | Until client/Censio deletes or contract end |
| Soft-deleted leads | Until restore or hard delete by Censio admin |
| `lead_audit_events` (lead history) | No time limit. Keeps the lead's name, email, phone and changed values, also after a hard delete |
| `lead_status_events` (status changes) | Deleted together with the lead. No contact details, only status, time and the user's id |
| `access_events` (sign-in log) | 90 days (cron purge) |

Removing a user deletes their login and profile. Their name and email stay in `lead_audit_events` and `access_events`, so the logs still show who did what.

## Data subject requests (DSAR)

1. Identify org and lead email in admin tools / SQL (service role).
2. Export: existing CSV export + admin export if needed.
3. Erasure of a lead. The lead history keeps contact details and old values, so it must be cleared too. History rows cannot be edited, only deleted, with the service role:
   1. Note the lead's id, then delete its history: `delete from lead_audit_events where lead_id = '<lead id>';`
   2. Hard delete the lead and its `customers` row. This writes one new history row with the contact details.
   3. Delete that row: `delete from lead_audit_events where metadata->>'leadId' = '<lead id>';`
   4. If the lead was already hard deleted, its older rows no longer have a `lead_id`. Find them by `lead_email` or `lead_phone` within the organization.
   5. Document the request outside the CRM.
4. Erasure of a removed user: delete or export their rows in `lead_audit_events` (by `actor_email`) and `access_events` (by `email`) if the request covers the logs.

## Security measures (summary)

See [SECURITY.md](./SECURITY.md): RLS tenant isolation, audit trail, encryption in transit (TLS), access control by role.

## Penetration test

Annual external test recommended (auth, IDOR, webhooks, cross-tenant). Scope in security roadmap Phase 6.

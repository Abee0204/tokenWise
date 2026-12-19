-- A private snapshot supports a future transactional report email.
alter table public.leads add column report_snapshot jsonb
  check (report_snapshot is null or (intent = 'save-report' and jsonb_typeof(report_snapshot) = 'object'));
alter table public.leads drop constraint leads_email_delivery_status_check;
alter table public.leads add constraint leads_email_delivery_status_check
  check (email_delivery_status in ('not_requested', 'awaiting_integration', 'pending', 'sent', 'failed'));
-- The existing UUID primary key is also the submission idempotency key.
-- Existing RLS and restricted grants remain in force.

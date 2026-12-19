-- Preserve historical statuses while adding the transactional delivery state machine.
alter table public.leads drop constraint leads_email_delivery_status_check;
alter table public.leads add constraint leads_email_delivery_status_check
  check (email_delivery_status in (
    'not_requested', 'awaiting_integration', 'pending', 'sending',
    'accepted', 'sent', 'failed', 'uncertain'
  ));
alter table public.leads
  add column resend_message_id text check (length(resend_message_id) between 1 and 128),
  add column email_attempted_at timestamptz,
  add constraint leads_accepted_message_id_check
    check (email_delivery_status <> 'accepted' or resend_message_id is not null),
  add constraint leads_sending_intent_check
    check (email_delivery_status not in ('sending', 'accepted', 'uncertain') or intent = 'save-report');

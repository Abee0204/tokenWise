-- Private server-managed data. Apply through the Supabase SQL Editor or CLI.
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  workload_snapshot jsonb not null check (
    jsonb_typeof(workload_snapshot) = 'array' and jsonb_array_length(workload_snapshot) > 0
  ),
  optimization_snapshot jsonb not null check (jsonb_typeof(optimization_snapshot) = 'object'),
  current_monthly_cost numeric not null check (current_monthly_cost >= 0 and current_monthly_cost < 'Infinity'::numeric),
  optimized_monthly_cost numeric not null check (optimized_monthly_cost >= 0 and optimized_monthly_cost < 'Infinity'::numeric),
  monthly_savings numeric not null check (monthly_savings >= 0 and monthly_savings < 'Infinity'::numeric),
  annual_savings numeric not null check (annual_savings >= 0 and annual_savings < 'Infinity'::numeric),
  pricing_version text not null check (length(trim(pricing_version)) between 1 and 100),
  report_schema_version integer not null check (report_schema_version > 0),
  check (optimized_monthly_cost <= current_monthly_cost),
  check (monthly_savings <= current_monthly_cost)
);
create index reports_created_at_idx on public.reports (created_at);

create table public.leads (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  email text not null check (
    length(email) <= 254 and email = lower(trim(email))
    and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
  ),
  company text check (length(trim(company)) between 1 and 200),
  role text check (length(trim(role)) between 1 and 120),
  monthly_ai_spend_band text check (monthly_ai_spend_band in ('under-100', '100-999', '1000-9999', '10000-plus', 'undisclosed')),
  report_id uuid references public.reports(id) on delete set null,
  intent text not null check (intent in ('consultation', 'price-drop', 'save-report', 'other')),
  email_delivery_status text not null default 'not_requested'
    check (email_delivery_status in ('not_requested', 'pending', 'sent', 'failed'))
);
create index leads_report_id_idx on public.leads (report_id) where report_id is not null;
create index leads_created_at_idx on public.leads (created_at);

-- Store a server-keyed HMAC of the normalized IP, never the raw address.
create table public.rate_limits (
  scope text not null check (scope in ('gemini_intake', 'lead_capture')),
  ip_hash text not null check (ip_hash ~ '^[0-9a-f]{64}$'),
  window_start timestamptz not null,
  expires_at timestamptz not null check (expires_at > window_start),
  request_count bigint not null default 0 check (request_count between 0 and 9007199254740991),
  primary key (scope, ip_hash, window_start)
);
create index rate_limits_expires_at_idx on public.rate_limits (expires_at);

-- Aggregates are maintained by future transactional reservation/reconciliation code.
-- Actual charges may exceed estimates, so accounting must be able to record overruns.
create table public.llm_daily_usage (
  budget_date date primary key,
  daily_limit_microusd bigint not null default 5000000 check (daily_limit_microusd = 5000000),
  reserved_microusd bigint not null default 0 check (reserved_microusd between 0 and 9007199254740991),
  confirmed_microusd bigint not null default 0 check (confirmed_microusd between 0 and 9007199254740991),
  total_requests bigint not null default 0 check (total_requests between 0 and 9007199254740991),
  confirmed_requests bigint not null default 0 check (confirmed_requests between 0 and 9007199254740991),
  failed_requests bigint not null default 0 check (failed_requests between 0 and 9007199254740991),
  uncertain_requests bigint not null default 0 check (uncertain_requests between 0 and 9007199254740991),
  check (confirmed_requests + failed_requests + uncertain_requests <= total_requests)
);

-- A request ID makes future reconciliation idempotent. Uncertain requests retain
-- their reservation until the provider charge is known.
create table public.llm_usage_reservations (
  id uuid primary key default gen_random_uuid(),
  budget_date date not null references public.llm_daily_usage(budget_date),
  created_at timestamptz not null default now(),
  reconciled_at timestamptz,
  reserved_microusd bigint not null check (reserved_microusd between 1 and 9007199254740991),
  actual_microusd bigint check (actual_microusd between 0 and 9007199254740991),
  status text not null default 'reserved' check (status in ('reserved', 'confirmed', 'failed', 'uncertain')),
  check ((created_at at time zone 'UTC')::date = budget_date),
  check (
    (status in ('reserved', 'uncertain') and actual_microusd is null and reconciled_at is null)
    or (status = 'confirmed' and actual_microusd is not null and reconciled_at is not null)
    or (status = 'failed' and actual_microusd = 0 and actual_microusd is not null and reconciled_at is not null)
  )
);
create index llm_usage_reservations_date_status_idx on public.llm_usage_reservations (budget_date, status);

-- No client policies are created. Only the server's service role may access data.
alter table public.reports enable row level security;
alter table public.leads enable row level security;
alter table public.rate_limits enable row level security;
alter table public.llm_daily_usage enable row level security;
alter table public.llm_usage_reservations enable row level security;
revoke all on table public.reports, public.leads, public.rate_limits, public.llm_daily_usage,
  public.llm_usage_reservations from public, anon, authenticated;
grant select, insert, update, delete on table public.reports, public.leads, public.rate_limits,
  public.llm_daily_usage, public.llm_usage_reservations to service_role;

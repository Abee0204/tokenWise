-- Keep the hard ceiling in the database while permitting a lower daily limit.
alter table public.llm_daily_usage drop constraint llm_daily_usage_daily_limit_microusd_check;
alter table public.llm_daily_usage add constraint llm_daily_usage_daily_limit_microusd_check
  check (daily_limit_microusd between 1 and 5000000);
alter table public.llm_daily_usage add column accounting_error boolean not null default false;
alter table public.llm_usage_reservations add column accounting_error boolean not null default false;
create index llm_daily_usage_accounting_error_idx on public.llm_daily_usage (budget_date) where accounting_error;

-- The shared transaction lock serializes reservations and reconciliation, including
-- across UTC days, so an accounting error freezes subsequent reservations.
create function public.reserve_llm_budget(p_max_microusd bigint, p_limit_microusd bigint)
returns table (status text, reservation_id uuid, remaining_microusd bigint, reset_at timestamptz)
language plpgsql security invoker set search_path = ''
as $$
declare
  v_now timestamptz;
  v_day date;
  v_reset timestamptz;
  v_usage public.llm_daily_usage%rowtype;
  v_id uuid;
  v_remaining bigint;
begin
  if p_max_microusd is null or p_max_microusd < 1 or p_max_microusd > 9007199254740991
    or p_limit_microusd is null or p_limit_microusd not between 1 and 5000000 then
    raise exception 'Invalid budget parameters' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(712409, 1);
  v_now := pg_catalog.clock_timestamp();
  v_day := (v_now at time zone 'UTC')::date;
  v_reset := ((v_day + 1)::timestamp at time zone 'UTC');
  if exists (select 1 from public.llm_daily_usage where accounting_error) then
    return query select 'blocked'::text, null::uuid, 0::bigint, v_reset;
    return;
  end if;
  insert into public.llm_daily_usage (budget_date, daily_limit_microusd)
    values (v_day, p_limit_microusd) on conflict (budget_date) do nothing;
  select * into strict v_usage from public.llm_daily_usage where budget_date = v_day for update;
  -- A lower configured limit can tighten an existing day, never raise it.
  if p_limit_microusd < v_usage.daily_limit_microusd then
    update public.llm_daily_usage set daily_limit_microusd = p_limit_microusd where budget_date = v_day;
    v_usage.daily_limit_microusd := p_limit_microusd;
  end if;
  v_remaining := greatest(0::bigint, v_usage.daily_limit_microusd - v_usage.confirmed_microusd - v_usage.reserved_microusd);
  if p_max_microusd > v_remaining then
    return query select 'exhausted'::text, null::uuid, v_remaining, v_reset;
    return;
  end if;
  insert into public.llm_usage_reservations (budget_date, created_at, reserved_microusd)
    values (v_day, v_now, p_max_microusd) returning id into v_id;
  update public.llm_daily_usage
    set reserved_microusd = reserved_microusd + p_max_microusd, total_requests = total_requests + 1
    where budget_date = v_day;
  return query select 'reserved'::text, v_id, v_remaining - p_max_microusd, v_reset;
end;
$$;

-- Null actual usage retains the entire reservation. An overrun is recorded and
-- freezes all future reservations until an operator investigates.
create function public.reconcile_llm_budget(p_reservation_id uuid, p_actual_microusd bigint, p_accounting_error boolean)
returns table (status text, accounting_error boolean)
language plpgsql security invoker set search_path = ''
as $$
declare
  v_res public.llm_usage_reservations%rowtype;
  v_error boolean;
begin
  if p_reservation_id is null or p_accounting_error is null or
    (p_actual_microusd is not null and p_actual_microusd not between 0 and 9007199254740991) then
    raise exception 'Invalid reconciliation parameters' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(712409, 1);
  select * into strict v_res from public.llm_usage_reservations where id = p_reservation_id for update;
  if v_res.status = 'confirmed' then
    if p_actual_microusd is distinct from v_res.actual_microusd or (p_accounting_error and not v_res.accounting_error) then
      raise exception 'Conflicting reconciliation' using errcode = '22023';
    end if;
    return query select 'confirmed'::text, v_res.accounting_error;
    return;
  end if;
  if v_res.status not in ('reserved', 'uncertain') then
    raise exception 'Invalid reservation state' using errcode = '22023';
  end if;
  v_error := v_res.accounting_error or p_accounting_error or coalesce(p_actual_microusd > v_res.reserved_microusd, false);
  if p_actual_microusd is null then
    update public.llm_daily_usage as d set
      uncertain_requests = d.uncertain_requests + case when v_res.status = 'reserved' then 1 else 0 end,
      accounting_error = d.accounting_error or v_error
      where d.budget_date = v_res.budget_date;
    update public.llm_usage_reservations set status = 'uncertain', accounting_error = v_error where id = p_reservation_id;
    return query select 'uncertain'::text, v_error;
    return;
  end if;
  update public.llm_daily_usage as d set
    reserved_microusd = d.reserved_microusd - v_res.reserved_microusd,
    confirmed_microusd = d.confirmed_microusd + p_actual_microusd,
    confirmed_requests = d.confirmed_requests + 1,
    uncertain_requests = d.uncertain_requests - case when v_res.status = 'uncertain' then 1 else 0 end,
    accounting_error = d.accounting_error or v_error
    where d.budget_date = v_res.budget_date;
  update public.llm_usage_reservations set status = 'confirmed', actual_microusd = p_actual_microusd,
    reconciled_at = pg_catalog.clock_timestamp(), accounting_error = v_error where id = p_reservation_id;
  return query select 'confirmed'::text, v_error;
end;
$$;

revoke all on function public.reserve_llm_budget(bigint, bigint) from public, anon, authenticated;
revoke all on function public.reconcile_llm_budget(uuid, bigint, boolean) from public, anon, authenticated;
grant execute on function public.reserve_llm_budget(bigint, bigint) to service_role;
grant execute on function public.reconcile_llm_budget(uuid, bigint, boolean) to service_role;

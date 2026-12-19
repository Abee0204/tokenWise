-- Preserve the original accounting migration, which may already be deployed.
alter table public.llm_usage_reservations
  add column discrepancy_microusd bigint
  check (discrepancy_microusd between 0 and 9007199254740991);

create or replace function public.reconcile_llm_budget(
  p_reservation_id uuid, p_actual_microusd bigint, p_accounting_error boolean
)
returns table (status text, accounting_error boolean)
language plpgsql security invoker set search_path = ''
as $$
declare
  v_res public.llm_usage_reservations%rowtype;
  v_day public.llm_daily_usage%rowtype;
  v_error boolean;
begin
  if p_reservation_id is null or p_accounting_error is null or
    (p_actual_microusd is not null and p_actual_microusd not between 0 and 9007199254740991) then
    raise exception 'Invalid reconciliation parameters' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(712409, 1);
  select * into strict v_res from public.llm_usage_reservations where id = p_reservation_id for update;
  select * into strict v_day from public.llm_daily_usage where budget_date = v_res.budget_date for update;

  if v_res.status = 'confirmed' then
    -- A late unknown result cannot undo a confirmed charge. Conflicting known
    -- results or newly reported accounting errors require operator review.
    if p_accounting_error or (p_actual_microusd is not null and p_actual_microusd <> v_res.actual_microusd) then
      update public.llm_daily_usage as d set accounting_error = true where d.budget_date = v_res.budget_date;
      update public.llm_usage_reservations set accounting_error = true,
        discrepancy_microusd = greatest(p_actual_microusd, discrepancy_microusd) where id = p_reservation_id;
      return query select 'confirmed'::text, true;
    else
      return query select 'confirmed'::text, v_res.accounting_error;
    end if;
    return;
  end if;
  if v_res.status not in ('reserved', 'uncertain') then
    raise exception 'Invalid reservation state' using errcode = '22023';
  end if;

  -- An extreme provider value must not cause a constraint failure that rolls
  -- back the freeze. Keep the reservation held and retain the reported value.
  if p_actual_microusd is not null and
    v_day.confirmed_microusd::numeric + p_actual_microusd::numeric > 9007199254740991 then
    update public.llm_daily_usage as d set accounting_error = true,
      uncertain_requests = d.uncertain_requests + case when v_res.status = 'reserved' then 1 else 0 end
      where d.budget_date = v_res.budget_date;
    update public.llm_usage_reservations set status = 'uncertain', accounting_error = true,
      discrepancy_microusd = p_actual_microusd where id = p_reservation_id;
    return query select 'uncertain'::text, true;
    return;
  end if;

  v_error := v_res.accounting_error or p_accounting_error or coalesce(p_actual_microusd > v_res.reserved_microusd, false);
  if p_actual_microusd is null then
    update public.llm_daily_usage as d set
      uncertain_requests = d.uncertain_requests + case when v_res.status = 'reserved' then 1 else 0 end,
      accounting_error = d.accounting_error or v_error where d.budget_date = v_res.budget_date;
    update public.llm_usage_reservations set status = 'uncertain', accounting_error = v_error where id = p_reservation_id;
    return query select 'uncertain'::text, v_error;
    return;
  end if;
  update public.llm_daily_usage as d set
    reserved_microusd = d.reserved_microusd - v_res.reserved_microusd,
    confirmed_microusd = d.confirmed_microusd + p_actual_microusd,
    confirmed_requests = d.confirmed_requests + 1,
    uncertain_requests = d.uncertain_requests - case when v_res.status = 'uncertain' then 1 else 0 end,
    accounting_error = d.accounting_error or v_error where d.budget_date = v_res.budget_date;
  update public.llm_usage_reservations set status = 'confirmed', actual_microusd = p_actual_microusd,
    reconciled_at = pg_catalog.clock_timestamp(), accounting_error = v_error,
    discrepancy_microusd = case when v_error then greatest(p_actual_microusd, discrepancy_microusd) else discrepancy_microusd end
    where id = p_reservation_id;
  return query select 'confirmed'::text, v_error;
end;
$$;

revoke all on function public.reconcile_llm_budget(uuid, bigint, boolean) from public, anon, authenticated;
grant execute on function public.reconcile_llm_budget(uuid, bigint, boolean) to service_role;

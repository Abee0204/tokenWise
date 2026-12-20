-- Fail the transaction if the lead association was suppressed or not recorded.
create or replace function public.publish_lead_report(p_lead_id uuid, p_workloads jsonb, p_snapshot jsonb,
  p_allow_create boolean) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  lead public.leads%rowtype;
  existing public.reports%rowtype;
  v_report_id uuid;
  v_associated_id uuid;
  inputs jsonb;
  private_inputs jsonb;
begin
  select * into lead from public.leads where id = p_lead_id for update;
  if not found or lead.intent <> 'save-report' or not lead.publication_consent
    or lead.report_snapshot is null then
    raise exception 'Publication unavailable' using errcode = '22023';
  end if;
  if jsonb_typeof(p_workloads) is distinct from 'array'
    or jsonb_typeof(p_snapshot->'workloads') is distinct from 'array'
    or p_snapshot->>'format' is distinct from 'tokenwise-public-v1'
    or p_snapshot->'totals' is null
    or (coalesce(lead.report_snapshot->'result'->'totals', '{}'::jsonb) @> (p_snapshot->'totals')) is distinct from true
    or lead.report_snapshot->'result'->>'pricingVersion' is distinct from p_snapshot->>'pricingVersion'
    or lead.report_snapshot->'result'->>'pricingCheckedOn' is distinct from p_snapshot->>'pricingCheckedOn' then
    raise exception 'Snapshot mismatch' using errcode = '22023';
  end if;
  select jsonb_agg(item->'input' order by ordinal) into inputs
    from jsonb_array_elements(p_snapshot->'workloads') with ordinality as x(item, ordinal);
  select jsonb_agg((item - 'id') order by ordinal) into private_inputs
    from jsonb_array_elements(lead.report_snapshot->'workloads') with ordinality as x(item, ordinal);
  if inputs is distinct from p_workloads or private_inputs is distinct from p_workloads then
    raise exception 'Snapshot mismatch' using errcode = '22023';
  end if;
  if lead.report_id is not null then
    select * into existing from public.reports where id = lead.report_id;
    if not found or existing.optimization_snapshot is distinct from p_snapshot
      or existing.workload_snapshot is distinct from p_workloads then
      raise exception 'Snapshot mismatch' using errcode = '22023';
    end if;
    return existing.id;
  end if;
  if p_allow_create is distinct from true then
    raise exception 'Publication unavailable' using errcode = '22023';
  end if;
  v_report_id := pg_catalog.gen_random_uuid();
  insert into public.reports (id, workload_snapshot, optimization_snapshot, current_monthly_cost,
    optimized_monthly_cost, monthly_savings, annual_savings, pricing_version, report_schema_version)
  values (v_report_id, p_workloads, p_snapshot, (p_snapshot->'totals'->>'currentMonthlyCost')::numeric,
    (p_snapshot->'totals'->>'optimizedMonthlyCost')::numeric, (p_snapshot->'totals'->>'monthlySavings')::numeric,
    (p_snapshot->'totals'->>'annualSavings')::numeric, p_snapshot->>'pricingVersion', 1);
  update public.leads set report_id = v_report_id where id = p_lead_id
    returning report_id into v_associated_id;
  if not found or v_associated_id is distinct from v_report_id then
    raise exception 'Publication association failed' using errcode = '55000';
  end if;
  return v_report_id;
end;
$$;
revoke all on function public.publish_lead_report(uuid, jsonb, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.publish_lead_report(uuid, jsonb, jsonb, boolean) to service_role;

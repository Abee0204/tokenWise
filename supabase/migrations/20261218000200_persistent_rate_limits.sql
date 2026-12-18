-- Extend the existing scope constraint without changing the applied migration.
alter table public.rate_limits drop constraint rate_limits_scope_check;
alter table public.rate_limits add constraint rate_limits_scope_check
  check (scope in ('gemini_intake', 'lead_capture', 'report_creation'));

-- One atomic upsert serializes competing requests on the window's primary key.
-- The database owns both the policy and the UTC-aligned window clock.
create function public.consume_rate_limit(p_scope text, p_ip_hash text)
returns table (allowed boolean, remaining integer, reset_at timestamptz, retry_after_seconds integer)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_limit integer;
  v_seconds integer;
  v_start timestamptz;
  v_reset timestamptz;
  v_count bigint;
begin
  case p_scope
    when 'gemini_intake' then v_limit := 5; v_seconds := 600;
    when 'lead_capture' then v_limit := 3; v_seconds := 3600;
    when 'report_creation' then v_limit := 10; v_seconds := 3600;
    else raise exception 'Invalid rate limit scope' using errcode = '22023';
  end case;
  if p_ip_hash is null or p_ip_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid IP hash' using errcode = '22023';
  end if;
  v_start := pg_catalog.to_timestamp(
    (pg_catalog.floor(extract(epoch from v_now) / v_seconds) * v_seconds)::double precision
  );
  v_reset := v_start + pg_catalog.make_interval(secs => v_seconds);

  insert into public.rate_limits as counter (scope, ip_hash, window_start, expires_at, request_count)
  values (p_scope, p_ip_hash, v_start, v_reset, 1)
  on conflict (scope, ip_hash, window_start) do update
    set request_count = counter.request_count + 1
    where counter.request_count < v_limit
  returning counter.request_count into v_count;

  return query select
    v_count is not null,
    (v_limit - coalesce(v_count, v_limit))::integer,
    v_reset,
    greatest(1, pg_catalog.ceil(extract(epoch from (v_reset - v_now)))::integer);
end;
$$;

revoke all on function public.consume_rate_limit(text, text) from public, anon, authenticated;
grant execute on function public.consume_rate_limit(text, text) to service_role;

-- A random request key makes repeated publication requests idempotent.
alter table public.reports add column creation_key uuid unique;

-- Published snapshots cannot be edited, even by the application service role.
create function public.prevent_report_snapshot_update() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  raise exception 'Published reports are immutable' using errcode = '55000';
end;
$$;
revoke all on function public.prevent_report_snapshot_update() from public, anon, authenticated;
create trigger reports_immutable before update on public.reports
for each row execute function public.prevent_report_snapshot_update();
-- Existing RLS and restricted table grants remain in force.

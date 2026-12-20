-- Read-only. Run in the intended project's Supabase SQL Editor.
-- All five tables should have RLS enabled. Client table and column grants should be false.
select c.relname, c.relrowsecurity as rls_enabled, c.relforcerowsecurity as rls_forced,
       r.role_name,
       has_table_privilege(r.role_name, c.oid, 'SELECT') as can_select,
       has_table_privilege(r.role_name, c.oid, 'INSERT') as can_insert,
       has_table_privilege(r.role_name, c.oid, 'UPDATE') as can_update,
       has_table_privilege(r.role_name, c.oid, 'DELETE') as can_delete,
       has_any_column_privilege(r.role_name, c.oid, 'SELECT') as column_select,
       has_any_column_privilege(r.role_name, c.oid, 'INSERT') as column_insert,
       has_any_column_privilege(r.role_name, c.oid, 'UPDATE') as column_update
from pg_class c join pg_namespace n on n.oid = c.relnamespace
cross join (values ('anon'), ('authenticated'), ('service_role')) r(role_name)
where n.nspname = 'public' and c.relname in
  ('reports', 'leads', 'rate_limits', 'llm_daily_usage', 'llm_usage_reservations')
order by c.relname, r.role_name;

-- PUBLIC is represented by grantee OID 0. Expect no rows.
select c.relname, a.privilege_type
from pg_class c join pg_namespace n on n.oid = c.relnamespace
cross join lateral aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a
where n.nspname = 'public' and c.relname in
  ('reports', 'leads', 'rate_limits', 'llm_daily_usage', 'llm_usage_reservations') and a.grantee = 0;

-- Expect invoker mode, empty search_path, no client execution, service execution
-- for the four RPCs. The trigger function need not be executable by service_role.
select p.proname, pg_get_function_identity_arguments(p.oid) as arguments,
       p.prosecdef as security_definer, p.proconfig,
       has_function_privilege('anon', p.oid, 'EXECUTE') as anon_execute,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_execute,
       has_function_privilege('service_role', p.oid, 'EXECUTE') as service_execute
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in
  ('consume_rate_limit', 'reserve_llm_budget', 'reconcile_llm_budget',
   'publish_lead_report', 'prevent_report_snapshot_update')
order by p.proname;

-- Expect no rows for PUBLIC execution.
select p.proname, a.privilege_type
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
where n.nspname = 'public' and p.proname in
  ('consume_rate_limit', 'reserve_llm_budget', 'reconcile_llm_budget',
   'publish_lead_report', 'prevent_report_snapshot_update') and a.grantee = 0;

-- Review any policies, constraints and the immutable-report trigger.
select tablename, policyname, roles, cmd, qual, with_check
from pg_policies where schemaname = 'public' and tablename in
  ('reports', 'leads', 'rate_limits', 'llm_daily_usage', 'llm_usage_reservations');

select c.relname, con.conname, pg_get_constraintdef(con.oid) as definition
from pg_constraint con join pg_class c on c.oid = con.conrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname in
  ('reports', 'leads', 'rate_limits', 'llm_daily_usage', 'llm_usage_reservations')
order by c.relname, con.conname;

select t.tgname, t.tgenabled, pg_get_triggerdef(t.oid) as definition
from pg_trigger t where t.tgrelid = 'public.reports'::regclass and not t.tgisinternal;

-- Check the installed function body for the post-insert association guard.
-- Expect one row with both checks true. This checks the definition, not rollback behavior.
select p.proname,
       position('returning report_id' in lower(pg_get_functiondef(p.oid))) > 0 as returns_association,
       position('publication association failed' in lower(pg_get_functiondef(p.oid))) > 0 as has_guard
from pg_proc p
where p.oid = 'public.publish_lead_report(uuid,jsonb,jsonb,boolean)'::regprocedure;

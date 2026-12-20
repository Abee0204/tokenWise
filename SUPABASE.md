# Supabase infrastructure

## Setup

Create a Supabase project and copy its project URL and server secret key from the dashboard into `.env.local`.

```dotenv
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SECRET_KEY=
```

Use the legacy service role key in `SUPABASE_SERVICE_ROLE_KEY` only if a secret key is unavailable. The secret key takes precedence. Never prefix either key with `NEXT_PUBLIC_`, commit it, or send it to a browser. The example file contains placeholders only. Restart the Next.js server after changing environment variables.

`src/lib/supabase/server.ts` provides a lazy, server-only admin client. Missing or invalid configuration returns null. Callers must handle that result. Manual calculation and builds do not require Supabase.

## Apply migrations

Review `supabase/migrations/20261218000100_tokenwise_infrastructure.sql` and the target database first. The migration creates new tables and deliberately fails if names already exist. The read-only connectivity check found that the configured project already responds to a request for `reports`; inspect its schema and migration history before applying anything. Do not drop or overwrite existing tables to make this migration run.

For a new project, the CLI workflow from the repository root is

```powershell
npx supabase init
npx supabase login
npx supabase link --project-ref YOUR_PROJECT_REF
npx supabase migration list
npx supabase db push --dry-run --linked
```

Initialize only if `supabase/config.toml` is absent. Review the generated configuration and the dry run. When the target and migration are confirmed, an authorized operator can run

```powershell
npx supabase db push --linked
```

The CLI records migration history. If applying through the SQL Editor instead, open the target project, choose SQL Editor, paste the entire migration file into a new query and run it once after reviewing the existing schema. SQL Editor execution does not record CLI migration history. Reconcile the history before future CLI pushes. Use `supabase migration repair` only after verifying the exact migration was applied.

## Tables and privacy

| Table | Responsibility |
| --- | --- |
| `reports` | Random UUID, timestamp, sanitized workload and engine snapshots, cost totals, pricing and schema versions. |
| `leads` | Private contact details, intent, optional report link and delivery status. |
| `rate_limits` | Per-scope, per-window counters keyed by a server-generated HMAC of the normalized IP, with expiration. |
| `llm_daily_usage` | UTC daily aggregates in integer microdollars and request counts. |
| `llm_usage_reservations` | Per-request reservation IDs, outcomes and actual charges for future idempotent reconciliation. |

All tables have RLS enabled, no client policies, and no grants to anonymous or authenticated clients. The service role has explicit data access and bypasses RLS. Keep it on the server and authorize each future operation. Public report endpoints must return an allowlisted projection only. Never include lead details, raw descriptions, or other personal data in report snapshots. Validate and sanitize snapshots before writing them. No public endpoint is provided here.

## Daily LLM budget

Apply `supabase/migrations/20261218000300_atomic_llm_budget.sql` and then `supabase/migrations/20261219000100_harden_llm_reconciliation.sql` after the infrastructure and rate-limit migrations. If the budget migration is already applied, apply only the hardening migration. Review the target and CLI dry run first, or run each pending file once in the Supabase SQL Editor and reconcile migration history as described above. No remote migration is applied automatically.

Set `GEMINI_DAILY_BUDGET_MICROUSD` to an integer from 1 to 5,000,000. An unset value defaults to 5,000,000. The database accepts only limits within that ceiling and can tighten an existing day's limit. Keep the Gemini key dedicated to TokenWise so other applications cannot spend outside this accounting. This is an application-enforced cap, with pricing and provider usage assumptions, and does not replace a provider billing cap.

The reservation RPC takes a transaction-scoped advisory lock shared with reconciliation, obtains the UTC date from the database clock, and checks confirmed plus reserved microdollars before inserting a reservation and updating the daily aggregate. All callers use the same lock, including across midnight. The reconciliation RPC charges the original reservation's UTC day, releases verified unused capacity once, and retains the full reservation for missing usage, timeouts and ambiguous failures. An accounting discrepancy freezes future reservations across days until an operator investigates. Uncertain reservations require manual review; never release them without verified charges. Database errors fail closed. Both RPCs are restricted to the server role.

The full model input limit is used as the conservative bound for the entire text prompt, including system instructions and schema. The output allowance includes thinking. This reserves 274,432 microdollars per request before reconciliation; a configured limit below that amount cannot admit a request. See PRICING_SOURCES.md for pricing assumptions. Production Gemini access remains disabled.

If reconciliation fails, the reservation stays held and the response fails closed. An operator must investigate held reservations and reconcile only against verified usage. An overrun freezes new reservations when its discrepancy is recorded in PostgreSQL. If the database is unavailable during reconciliation, the application cannot persist that discrepancy until an operator investigates. Monitor reconciliation failures and provider billing before enabling wider access.

### Verify budget concurrency

Use an isolated local PostgreSQL database named `tokenwise_budget_test` on port 54322 with Supabase roles and all four migrations applied. Use a disposable database with empty budget tables, never a shared or remote project. With PowerShell 7 and `psql` installed, configure local PostgreSQL authentication without printing credentials, then run

```powershell
pwsh -File supabase/tests/verify-llm-budget-concurrency.ps1
```

The script uses 20 concurrent connections, checks the exact boundary, idempotent reconciliation and overrun freeze. It refuses nonempty budget tables and leaves synthetic records in the disposable database. Dispose of that database after inspection. The script does not call Gemini. Mocked tests cannot establish PostgreSQL concurrency behavior.

### Remote verification on a disposable project

Provision a separate disposable Supabase project and manually apply all four migrations there. Never use the application project for this test. Supply its canonical URL and server key through `TOKENWISE_TEST_SUPABASE_URL` and `TOKENWISE_TEST_SUPABASE_SECRET_KEY` in the local process environment. Keep the application `SUPABASE_URL` configured so the verifier can reject the same project. Do not print or commit keys.

```powershell
node supabase/tests/verify-llm-budget-remote.mjs --confirm-isolated-project=YOUR_TEST_PROJECT_REF
```

The verifier requires distinct canonical project references and empty application tables. It creates synthetic reservations, checks concurrent capacity, exact boundaries, invalid limits, reconciliation, uncertain usage, previous-day attribution and discrepancy freezes. It deliberately leaves the test project frozen and does not delete records. Dispose of the test project afterward. Previous-day attribution is simulated. Add `--wait-for-utc-rollover` to also verify a real new UTC budget day; this may wait up to 24 hours. No Gemini calls are made.

#### Configure the remote verifier

Append these entries to the repository's ignored `.env.local` file. Keep the existing `SUPABASE_URL` and application credentials unchanged. Replace the placeholders with the **tokenwise-test** project URL and its server secret key from the Supabase dashboard.

```dotenv
TOKENWISE_TEST_SUPABASE_URL=https://YOUR_TEST_PROJECT_REF.supabase.co
TOKENWISE_TEST_SUPABASE_SECRET_KEY=YOUR_TEST_PROJECT_SERVER_SECRET_KEY
```

The script requires the test project reference to differ from the application reference in `SUPABASE_URL`, rejects a matching key, and requires the explicit reference in the command. Never use a publishable key or put secrets in `.env.example`. The `.env*` ignore rule covers `.env.local`; verify with `git check-ignore -v .env.local` and `git ls-files -- .env.local` (the latter should return nothing). Keep these values out of chat and Git.

Run the command above without `--wait-for-utc-rollover` for the standard check. The script checks the references before making requests. Once started it writes only to the disposable test project and leaves its synthetic accounting frozen.

#### Verify RPC permissions

In the **test project's** SQL Editor, run this read-only query. Expect two rows with `security_definer`, `public_execute`, `anon_execute` and `authenticated_execute` false, and `service_execute` true.

```sql
select p.oid::regprocedure as function_name,
       p.prosecdef as security_definer,
       exists (
         select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
         where a.grantee = 0 and a.privilege_type = 'EXECUTE'
       ) as public_execute,
       has_function_privilege('anon', p.oid, 'EXECUTE') as anon_execute,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_execute,
       has_function_privilege('service_role', p.oid, 'EXECUTE') as service_execute
from pg_proc p
where p.oid in (
  to_regprocedure('public.reserve_llm_budget(bigint,bigint)'),
  to_regprocedure('public.reconcile_llm_budget(uuid,bigint,boolean)')
)
order by p.oid::regprocedure::text;
```

The server key alone cannot establish the effective privileges of `anon`, `authenticated` or `PUBLIC` through the standard REST interface. Inspect the deployed grants in SQL Editor.

#### Verification status

The developer confirmed all four migrations were applied to the separate test project. The remote verifier passed on 2026-12-19. Twenty concurrent reservations produced ten accepted and ten rejected at the synthetic 100-microdollar limit. Exact-boundary admission, exhaustion, invalid limits, successful and duplicate reconciliation, retained uncertain usage, previous-day attribution, overrun freezing and conflicting reconciliation were checked.

At verification time, the test reference and key differed from the commented application configuration in `.env.local`. The application URL and key were supplied only to the verifier's isolation check. They were not used for remote requests. The developer subsequently restored the main application configuration.

The verifier left the disposable test project with synthetic accounting and a frozen budget, as designed. The verifier did not contact or modify the main project. The developer subsequently confirmed restricted RPC execution permissions in both projects. The read-only query above remains available for rechecking grants. Real UTC rollover remains untested; previous-day attribution passed using a synthetic fixture.

The server role retains direct table privileges, so a compromised server key can bypass the RPC. The $5 ceiling is enforced by the reservation RPC and daily-limit constraint for normal application configuration. Restrict and rotate server credentials if compromised. Conflicting reconciliations and aggregate overflow freeze future reservations and retain the reported discrepancy for review.

## Persistent rate limiting

Apply `supabase/migrations/20261218000200_persistent_rate_limits.sql` after the infrastructure migration. Review the target and use the CLI dry run and approved push described above, or run the new SQL in the SQL Editor and reconcile migration history. No remote migration was applied by this implementation. The applied infrastructure migration is unchanged.

| Scope | Limit | Window |
| --- | --- | --- |
| `gemini_intake` | 5 | 10 minutes |
| `lead_capture` | 3 | 1 hour |
| `report_creation` | 10 | 1 hour |

Gemini and lead capture use the limiter. The database owns policy and UTC-aligned fixed windows. The RPC atomically inserts or increments a counter under its primary-key lock, stopping at the limit. It returns the decision, remaining capacity, reset time and retry delay. Only `service_role` can execute it. The TypeScript policy mirrors the SQL for response validation. Change both in a new migration when changing policy.

Set `RATE_LIMIT_SECRET` in `.env.local` to a dedicated cryptographically random secret of at least 32 bytes. Keep it server-side and stable across instances. Rotation creates fresh buckets. IPs are normalized and HMAC-SHA256 hashed before the RPC; raw addresses and secrets are never stored or logged by the limiter.

On Vercel, trust `x-vercel-forwarded-for` only when the server environment sets `VERCEL=1` and requests arrive through Vercel's managed edge. Vercel documents that it overwrites the forwarding header. Reject missing, malformed or multi-address values. Do not expose a direct origin or reuse this trust rule behind another proxy. In local development, bind Next.js to `127.0.0.1`. All loopback requests share one bucket, and forwarding headers are ignored. Host checks cannot authenticate a remote socket, so do not expose the development server publicly. Other hosting environments fail closed until a trusted identity mechanism is implemented.

Fixed windows allow bursts across a boundary. Supabase errors, missing secrets, invalid identity or malformed RPC results prevent Gemini calls with HTTP 503. Exhausted capacity returns HTTP 429 with `Retry-After`. The existing per-process concurrency guard remains in place. The limiter does not enforce the daily spending cap.

Expired counters can be removed by a privileged maintenance job after a grace period. Schedule and monitor this separately, for example

```sql
delete from public.rate_limits where expires_at < now() - interval '1 day';
```

The expiry index supports cleanup. Do not delete active windows. See [Vercel request headers](https://vercel.com/docs/headers/request-headers) for the platform trust assumption.

### PostgreSQL concurrency verification

Use an isolated local Supabase database with both migrations applied. Start the local stack with the official CLI and Docker, then run the PowerShell 7 script below from the repository root with `psql` installed. It connects only to the default local port 54322 as the local `postgres` user. Configure local PostgreSQL authentication via `PGPASSWORD` or a password file without printing credentials. The script uses a fresh random hash and leaves its expired test counter for normal cleanup.

```powershell
pwsh -File supabase/tests/verify-rate-limit-concurrency.ps1
```

The script sends 20 concurrent SQL calls as `service_role` in one window and asserts exactly five allowed and 15 blocked. It refuses to start near a window boundary. Also check permissions in the local SQL Editor or `psql`

```sql
select has_function_privilege('anon', 'public.consume_rate_limit(text,text)', 'execute') as anon_allowed,
       has_function_privilege('authenticated', 'public.consume_rate_limit(text,text)', 'execute') as authenticated_allowed,
       has_function_privilege('service_role', 'public.consume_rate_limit(text,text)', 'execute') as server_allowed;
```

Expect false, false, true. Check the `PUBLIC` grant separately with the following read-only query in the SQL Editor

```sql
select exists (
  select 1
  from pg_proc p
  cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
  where p.oid = 'public.consume_rate_limit(text,text)'::regprocedure
    and a.grantee = 0 and a.privilege_type = 'EXECUTE'
) as public_execute;
```

Expect false. For expiration, reuse a test hash after its returned reset time and verify a new allowance. Unit tests mock the RPC and do not establish PostgreSQL concurrency guarantees.

### Configured project verification

On December 18, 2026, the configured server credentials successfully called the RPC. The synthetic verifier observed five allowed Gemini calls, a blocked sixth call, correct remaining counts and UTC-aligned reset times. Separate identities and lead/report policies had independent counters. Twenty concurrent calls produced five allowed and 15 blocked. After the real window expired, the next call received a fresh allowance. The verifier removed only its randomly generated synthetic counters.

Run the same opt-in check with `node supabase/tests/verify-rate-limit-remote.mjs --confirm-synthetic`. It writes temporary synthetic counters to the configured project and waits up to approximately ten minutes for a real rollover. It never calls Gemini. If interrupted, expired synthetic counters can be removed by the maintenance job.

The configured secret key cannot establish anonymous or authenticated PostgreSQL privileges. No database connection or publishable key was configured, and the dashboard required sign-in. Run the SQL privilege checks above in the SQL Editor to verify the deployed grants. The migration revokes execution from `PUBLIC`, `anon` and `authenticated` and grants it to `service_role`.

Mocked application tests separately cover HTTP 429 with `Retry-After`, HTTP 503 on database failure, and no Gemini invocation for blocked or unavailable requests. No live Gemini generation was used in verification.

References: [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys), [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [database migrations](https://supabase.com/docs/guides/deployment/database-migrations), [CLI reference](https://supabase.com/docs/reference/cli/introduction).

## Secure lead capture

Apply `supabase/migrations/20261219000200_secure_lead_capture.sql` after the existing migrations. Review it in SQL Editor and run it on the intended project, or review `supabase db push --dry-run` before an approved CLI push. No remote migration is applied automatically.

The migration adds a private `report_snapshot` to `leads` and an `awaiting_integration` delivery status. Existing RLS and restricted grants remain unchanged. Only report requests store a server-recomputed snapshot; consultation and price-drop requests store contact details and intent without a snapshot. Contact details stay in the private leads table. Report requests do not subscribe users to marketing. No email is sent or meeting booked by this endpoint, and price monitoring is not implemented.

`POST /api/leads` validates the request and uses the existing persistent `lead_capture` policy (three requests per IP per hour). A limiter or database failure returns 503. A blocked request returns 429 with `Retry-After`. The client generates a random submission UUID and reuses it for retries with the same details. The primary key prevents duplicate inserts, and conflicting reuse returns 409 without overwriting a record. A reload creates a new submission ID. Retries count toward the rate limit. Lead retention and future delivery processing require separate operational policies.

### Isolated lead verification

On 2026-12-19 the real server handler and persistent limiter passed against the separate test project. Synthetic example.com submissions covered all intents, optional fields, rejected invalid email and manipulated financial values or intent, server-computed private report snapshots, awaiting-integration status, concurrent duplicate submissions, conflicting reuse and the fourth-request 429 with Retry-After. Only this run's UUID/email pairs and random rate-limit buckets were deleted. The database-outage path was checked with an injected failure. No Gemini requests or budget operations were performed.

To repeat, configure `TOKENWISE_TEST_SUPABASE_URL` and `TOKENWISE_TEST_SUPABASE_SECRET_KEY` in ignored `.env.local` alongside the distinct main project configuration. Confirm the test project reference explicitly. The verifier refuses matching projects or keys and never uses the main project for requests.

```powershell
$testProjectReference = node -e "require('@next/env').loadEnvConfig(process.cwd(),true,{info(){},error(){}});process.stdout.write(new URL(process.env.TOKENWISE_TEST_SUPABASE_URL).hostname.split('.')[0])"
node supabase/tests/verify-leads-remote.mjs "--confirm-isolated-project=$testProjectReference"
```

The secret key bypasses RLS and cannot verify client-role permissions. In each project's SQL Editor, run this read-only query. Expect all four privilege columns to be false for both client roles and true for the server role, with RLS enabled.

```sql
select r.role_name,
       has_table_privilege(r.role_name, 'public.leads', 'SELECT') as table_select,
       has_any_column_privilege(r.role_name, 'public.leads', 'SELECT') as column_select,
       has_table_privilege(r.role_name, 'public.leads', 'INSERT') as table_insert,
       has_any_column_privilege(r.role_name, 'public.leads', 'INSERT') as column_insert,
       c.relrowsecurity as rls_enabled
from (values ('anon'), ('authenticated'), ('service_role')) as r(role_name)
cross join pg_class c
where c.oid = 'public.leads'::regclass;

select policyname, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'public' and tablename = 'leads';
```

No client policies should exist. These deployed role checks remain manual until role-specific credentials or SQL access are available.

### Transactional email state

Apply `supabase/migrations/20261219000300_resend_delivery.sql` after secure lead capture and before enabling Resend. It adds private message ID and attempt timestamp columns and expands the delivery status constraint. Existing grants and RLS remain in force. Review and apply through SQL Editor or an approved CLI migration push. No remote migration was applied automatically. See [EMAIL.md](EMAIL.md) for state transitions and recovery.

### Email verification and permissions

On 2026-12-19, the isolated verifier passed atomic concurrent claims, duplicate prevention, acceptance ID persistence, failure and uncertainty, simulated update failure and recovery, and invalid-state constraints. No budget records were touched. One approved live email was accepted and its message ID and financial snapshot were verified in the isolated project. Inbox arrival is a separate check.

The email implementation uses conditional table updates and has no dedicated email RPC. The server role can update leads and bypasses RLS. Run these read-only queries in each SQL Editor to verify effective client privileges and policies. Expect all client privilege columns to be false, RLS enabled, and no client policies.

```sql
select r.role_name,
       has_table_privilege(r.role_name, 'public.leads', 'SELECT') as can_select,
       has_table_privilege(r.role_name, 'public.leads', 'INSERT') as can_insert,
       has_table_privilege(r.role_name, 'public.leads', 'UPDATE') as can_update,
       has_table_privilege(r.role_name, 'public.leads', 'DELETE') as can_delete,
       has_any_column_privilege(r.role_name, 'public.leads', 'SELECT') as column_select,
       has_any_column_privilege(r.role_name, 'public.leads', 'INSERT') as column_insert,
       has_any_column_privilege(r.role_name, 'public.leads', 'UPDATE') as column_update,
       c.relrowsecurity as rls_enabled
from (values ('anon'), ('authenticated'), ('service_role')) r(role_name)
cross join pg_class c where c.oid = 'public.leads'::regclass;

select policyname, roles, cmd, qual, with_check
from pg_policies where schemaname = 'public' and tablename = 'leads';

select p.oid::regprocedure as function_name,
       has_function_privilege('anon', p.oid, 'EXECUTE') as anon_execute,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_execute,
       has_function_privilege('service_role', p.oid, 'EXECUTE') as server_execute,
       exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
               where a.grantee = 0 and a.privilege_type = 'EXECUTE') as public_execute
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and
      (p.proname ilike '%email%' or p.proname ilike '%lead%' or p.proname = 'consume_rate_limit');
```

For server-only functions expect false, false, true and false respectively. These role grants were not queried through the server secret. Constraints were tested with the server role and do not establish client permissions.

To repeat the mocked database check, configure distinct test credentials as above and run

```powershell
$testProjectReference = node -e "require('@next/env').loadEnvConfig(process.cwd(),true,{info(){},error(){}});process.stdout.write(new URL(process.env.TOKENWISE_TEST_SUPABASE_URL).hostname.split('.')[0])"
node supabase/tests/verify-email-state-remote.mjs "--confirm-isolated-project=$testProjectReference"
```

## Unlisted public reports

Apply `supabase/migrations/20261219000400_public_report_snapshots.sql` after the existing migrations using SQL Editor or an approved CLI push. It adds a unique nullable publication request key and prevents updates to report rows. Existing RLS and grants remain unchanged. No remote migration was applied during implementation.

`POST /api/reports` requires explicit publication consent, a random creation key and validated workloads. The server recalculates results, applies the persistent `report_creation` limit of 10 requests per IP per hour, and stores a versioned allowlisted snapshot. Repeating the same key and workloads returns the original link. Conflicting reuse returns 409. Database or limiter failures return 503. Reports are independent of leads and email.

The unlisted `/reports/[id]` page reads the stored snapshot using the server-only client. It never recalculates historical prices. Anyone with the UUID link can view it. Workload IDs, free-text descriptions, contact data, IP addresses and internal creation keys are excluded. The page requests no indexing and uses a no-referrer policy. There is no listing endpoint or automatic expiry. Treat links as shareable access credentials and plan a retention policy before production.

### Step 8.1 verification

The isolated test project passed real report insertion and retrieval, UUID uniqueness, concurrent idempotency, immutable-update rejection, version persistence, deterministic financial comparison, rejection of private and financial fields, and the persistent report limit with Retry-After. A simulated Supabase outage returned 503. No Gemini or email calls were made. Only the verifier's random publication keys and its random-keyed local rate bucket were deleted.

Two independent Chrome profiles verified confirmation before publication, copying and opening the link without authentication or existing local storage, matching figures, no synthetic private workload identifier on the page, and an unchanged published snapshot after editing the original. The dashboard and shared page were checked at desktop and 375px widths for horizontal overflow. The client-role permissions require a separate check because the verifier uses server credentials.

To repeat, set `TOKENWISE_TEST_SUPABASE_URL` and `TOKENWISE_TEST_SUPABASE_SECRET_KEY` in ignored `.env.local` alongside the distinct main project configuration. Chrome is required; set `CHROME_PATH` if it is not installed in the default location. The verifier copies the app into a temporary ignored build directory, uses an isolated loopback server, and cleans up only its synthetic records.

```powershell
$testProjectReference = node -e "require('@next/env').loadEnvConfig(process.cwd(),true,{info(){},error(){}});process.stdout.write(new URL(process.env.TOKENWISE_TEST_SUPABASE_URL).hostname.split('.')[0])"
node supabase/tests/verify-reports-remote.mjs "--confirm-isolated-project=$testProjectReference"
```

Run these read-only queries in each project's SQL Editor to verify client permissions. Expect false for every client privilege, no PUBLIC grants, RLS enabled and no client policies. The server role bypasses RLS and cannot prove client-role restrictions by itself.

```sql
select r.role_name,
       has_table_privilege(r.role_name, 'public.reports', 'SELECT') as can_select,
       has_table_privilege(r.role_name, 'public.reports', 'INSERT') as can_insert,
       has_table_privilege(r.role_name, 'public.reports', 'UPDATE') as can_update,
       has_table_privilege(r.role_name, 'public.reports', 'DELETE') as can_delete,
       has_any_column_privilege(r.role_name, 'public.reports', 'SELECT') as column_select,
       has_any_column_privilege(r.role_name, 'public.reports', 'INSERT') as column_insert,
       has_any_column_privilege(r.role_name, 'public.reports', 'UPDATE') as column_update,
       c.relrowsecurity as rls_enabled
from (values ('anon'), ('authenticated')) r(role_name)
cross join pg_class c where c.oid = 'public.reports'::regclass;

select a.privilege_type
from pg_class c
cross join lateral aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a
where c.oid = 'public.reports'::regclass and a.grantee = 0;

select policyname, roles, cmd, qual, with_check
from pg_policies where schemaname = 'public' and tablename = 'reports';
```

### Standalone report presentation

Step 8.2 renders the existing versioned public snapshot through the server-only retrieval utility. It does not query current model prices or change the database schema. Invalid IDs, missing rows and unsupported or malformed snapshots return the report-unavailable page. Database errors use a separate retryable error boundary. The page remains unlisted and requests no indexing. The public link grants access to its contents.

The standalone view includes browser printing, a copy-link control and a calculator link. Metadata is generic and contains no workload details or report identifiers. No social image endpoint is configured.

### Step 9.2 email publication consent

Apply `supabase/migrations/20261219000500_email_publication_consent.sql` to each intended project before deploying Step 9.2. In the Supabase SQL Editor, open the migration file, run its contents once as the database administrator, and verify that `leads.publication_consent` and `public.publish_lead_report(uuid,jsonb,jsonb,boolean)` exist. Alternatively, after confirming the CLI is linked to the intended project and migration history is current, run `supabase db push`. Do not run both approaches for the same migration.

The service-role-only, security-invoker function locks the lead, checks consent and the private snapshot's inputs, totals and pricing version, and atomically creates and associates an immutable public snapshot. Existing associations are reused only when the stored snapshots match. The application consumes the report-creation rate limit before allowing creation. RLS and existing table grants remain unchanged. No remote migration was applied during implementation.

Configure `TOKENWISE_PUBLIC_URL` with the trusted HTTPS application origin. Development also permits loopback HTTP. Missing or invalid configuration blocks opt-in publication; standalone email requests remain available.

### Step 9.2 isolated verification

The isolated test project passed schema availability, consented and standalone publication behavior, concurrent duplicate protection, financial consistency, privacy, immutable updates, mismatched associations, report rate limits and rejected report insertion. Email delivery was mocked. No budget records or main-project records were touched. The final run's exact synthetic identifiers were checked read-only after cleanup and none remained.

An earlier run stopped during the report-limit scenario and was cleaned up. The final run passed. The post-insert association failure was not induced because the verifier has no direct SQL session or safe test trigger. Verify client-role privileges in the SQL Editor with the read-only queries below.

```sql
select n.nspname, p.proname, pg_get_function_identity_arguments(p.oid) as arguments,
       p.prosecdef as security_definer,
       has_function_privilege('anon', p.oid, 'EXECUTE') as anon_execute,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_execute,
       has_function_privilege('service_role', p.oid, 'EXECUTE') as service_execute
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname = 'publish_lead_report';

select a.privilege_type as public_privilege
from pg_proc p
cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
where p.oid = 'public.publish_lead_report(uuid,jsonb,jsonb,boolean)'::regprocedure
  and a.grantee = 0;
```

Expect one function with `security_definer=false`, both client execution flags false and the service flag true. The second query should return no rows.

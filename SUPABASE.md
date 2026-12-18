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

## Future enforcement and limitations

The daily limit is 5,000,000 microdollars ($5). Future transactional code must lock the daily row, check confirmed plus reserved spending before accepting a conservative reservation, create the reservation and update counts atomically. Reconciliation must be idempotent, preserve uncertain reservations until charges are known, and record actual overruns. Handle UTC rollover and provider failures explicitly. The schema alone does not enforce the spending cap.

No budget transaction, lead capture, email delivery or public report route is implemented. Gemini remains development-only.

## Persistent rate limiting

Apply `supabase/migrations/20261218000200_persistent_rate_limits.sql` after the infrastructure migration. Review the target and use the CLI dry run and approved push described above, or run the new SQL in the SQL Editor and reconcile migration history. No remote migration was applied by this implementation. The applied infrastructure migration is unchanged.

| Scope | Limit | Window |
| --- | --- | --- |
| `gemini_intake` | 5 | 10 minutes |
| `lead_capture` | 3 | 1 hour |
| `report_creation` | 10 | 1 hour |

Only Gemini uses the limiter today. The database owns policy and UTC-aligned fixed windows. The RPC atomically inserts or increments a counter under its primary-key lock, stopping at the limit. It returns the decision, remaining capacity, reset time and retry delay. Only `service_role` can execute it. The TypeScript policy mirrors the SQL for response validation. Change both in a new migration when changing policy.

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

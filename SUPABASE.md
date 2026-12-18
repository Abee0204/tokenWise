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

Rate limiting needs atomic counter updates, trusted proxy handling, a separate server-side HMAC key, and expiration cleanup. The daily limit is 5,000,000 microdollars ($5). Future transactional code must lock the daily row, check confirmed plus reserved spending before accepting a conservative reservation, create the reservation and update counts atomically. Reconciliation must be idempotent, preserve uncertain reservations until charges are known, and record actual overruns. Handle UTC rollover and provider failures explicitly. The schema alone does not enforce the spending cap.

No rate limiter, budget transaction, lead capture, email delivery or public report route is implemented. Gemini remains development-only. The migration has not been applied remotely by this implementation.

References: [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys), [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [database migrations](https://supabase.com/docs/guides/deployment/database-migrations), [CLI reference](https://supabase.com/docs/reference/cli/introduction).

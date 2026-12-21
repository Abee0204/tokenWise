# Production deployment readiness

No deployment or provider activation is performed by this project step. The manual calculator and stored reports work with both providers disabled.

## Prepare

1. Review the migrations in `supabase/migrations/`. Apply them in filename order to the intended production project using the Supabase SQL Editor, or link the official CLI to that project and run `supabase db push` after checking migration history. Do not reapply migrations already recorded. Back up the database first.
2. Run `supabase/audits/production-security.sql` in the SQL Editor. Confirm RLS on all five tables, no client or PUBLIC grants, no client RPC execution, service-role access to the four RPCs, empty function search paths and the enabled report immutability trigger. Review any unexpected policies or grants before proceeding.
3. In Vercel, import the repository as a Next.js project with the repository root as the project root. Use `npm ci` for installation and `npm run build` for the build. Configure Production environment variables before selecting Deploy. Use separate services and credentials for Preview, or leave providers disabled there.
4. Set the actual HTTPS origin in `TOKENWISE_PUBLIC_URL`, with no path, query or credentials. Configure the matching domain in Vercel. Enable the Vercel system environment variables so `VERCEL=1` is available to functions.

Step 9.3 adds `20261219000600_verify_report_association.sql`. Apply it after the existing migrations. It replaces the publication RPC with a version that checks the lead update returned the expected report ID. If the update is suppressed or fails, the exception rolls back the report insert in the same transaction. The earlier isolated test covered a rejected insert; a forced post-insert update failure has not been tested. Test that scenario only in an isolated SQL environment.

## Environment

| Variable | Production setting |
| --- | --- |
| `TOKENWISE_PUBLIC_URL` | Actual canonical HTTPS origin |
| `SUPABASE_URL` | Production project HTTPS URL |
| `SUPABASE_SECRET_KEY` | Server-only Supabase secret key |
| `SUPABASE_SERVICE_ROLE_KEY` | Optional legacy alternative; omit when using the secret key |
| `RATE_LIMIT_SECRET` | Dedicated random secret, at least 32 bytes |
| `GEMINI_INTAKE_ENABLED` | `false` initially |
| `GEMINI_PRODUCTION_ENABLED` | `false` initially |
| `GEMINI_API_KEY` | Dedicated server-only TokenWise key when approved |
| `GEMINI_MODEL` | `gemini-3.1-flash-lite` |
| `GEMINI_DAILY_BUDGET_MICROUSD` | Start at `1000000` ($1); maximum `5000000` |
| `EMAIL_PROVIDER` | `resend` or `brevo`; defaults to `resend` |
| `BREVO_ENABLED` | `false` until approved |
| `BREVO_API_KEY` | Restricted server-only transactional key |
| `BREVO_SENDER_EMAIL` | Verified Brevo sender address |
| `BREVO_SENDER_NAME` | `TokenWise` |
| `BREVO_SENDER_VERIFIED` | `true` only after verifying the sender |
| `RESEND_ENABLED` | `false` initially |
| `RESEND_API_KEY` | Server-only sending key when approved |
| `RESEND_FROM_EMAIL` | Sender on a verified domain |
| `RESEND_SENDER_VERIFIED` | `false` until the domain is verified in Resend |

Generate a rate-limit secret with a cryptographically secure random generator, for example `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` in a private terminal. Store secrets in Vercel's server environment settings. Never use `NEXT_PUBLIC_` for credentials.

## Activation

For Brevo, set the selector and all Brevo variables in Vercel Production, then redeploy after approval. Sending requires `BREVO_ENABLED=true` and `BREVO_SENDER_VERIFIED=true`. Use a verified sender and monitor deliverability. Brevo may rewrite unauthenticated senders; the controlled test confirmed delivery to the sender only. Disable sending by setting `BREVO_ENABLED=false` and redeploying. No automatic fallback occurs.

Gemini requires both switches to be true in the Vercel Production environment. Preview deployments cannot activate it. Confirm the Vercel proxy, database grants, rate limiting, budget RPCs, model pricing and dedicated key first. The server reserves the maximum request cost before generation, limits output and retains uncertain reservations. The application ceiling covers only usage through this application and its dedicated key. Configure provider-side billing alerts and limits where available. Recheck official model pricing before activation and when prices change.

Resend requires explicit enablement, a Vercel Production deployment, a valid sender and `RESEND_SENDER_VERIFIED=true` after verifying the domain in the Resend dashboard. The flag is an operator attestation, not a live verification. `onboarding@resend.dev` only supports the account owner's testing email and is rejected in production. A provider acceptance is not proof of inbox delivery. Public links require separate consent and the canonical origin.

After approval, enable one integration at a time in Vercel and redeploy. Existing deployments retain their environment settings. No activation is needed for manual calculation.

## Smoke test and rollback

After a separately approved deployment, verify the landing page, manual calculation, saved draft, unlisted report and preview, security headers and mobile layout. Check database permissions and rate-limit behavior with isolated synthetic records. Verify provider paths with mocks first; any live provider test requires separate approval.

To stop new requests, set both Gemini switches, `RESEND_ENABLED` and `BREVO_ENABLED` to `false`, then redeploy. For an urgent incident revoke the affected provider key and disable or protect old deployments that still hold old settings. Review uncertain email and budget states before any manual recovery. Roll back to a known safe deployment with compatible migrations and disabled integrations.

## References

- [Vercel environment variables](https://vercel.com/docs/environment-variables)
- [Next.js on Vercel](https://vercel.com/docs/frameworks/full-stack/nextjs)
- [Vercel request headers](https://vercel.com/docs/headers/request-headers)
- [Resend testing sender restrictions](https://resend.com/docs/guides/neon-integration)
- [Gemini pricing assumptions](PRICING_SOURCES.md)
- [Google Gemini API pricing](https://ai.google.dev/gemini-api/docs/pricing)

The CSP allows inline scripts and styles for Next.js hydration and existing styles. A nonce-based policy would require a separate rendering review. Public report links and their previews are accessible to anyone possessing the UUID.

## Security review

The migrations enable RLS on all five tables, revoke client and PUBLIC access, and grant the server role access. The rate-limit, budget and publication RPCs use invoker security with an empty search path and restricted execution. Rate limits use atomic upserts. Budget reservation and reconciliation share a transaction lock and enforce the $5 ceiling in PostgreSQL. Email claims use conditional updates. A trigger rejects report updates, while deletion remains a privileged operation.

The service role bypasses RLS and must remain server-only. Check actual grants, policies and triggers with the read-only audit queries before enabling production. Vercel supplies the trusted IP header; a different proxy or self-hosted deployment needs a separately reviewed trust boundary. Production browser writes use the configured origin, and all write endpoints retain size limits and persistent rate limiting.

### Final verification and audit interpretation

The isolated test project was confirmed distinct from the configured main project. The consented-email verifier passed publication, concurrent duplicate claims, financial consistency, privacy, immutability, mismatch rejection, rate limiting and rejected insertion with mocked Resend. The exact recorded synthetic lead, report and rate-bucket identifiers were cleaned up and checked. No main records, budget records or providers were touched.

The local Webpack production build passed. A Chrome smoke test against that build and the isolated database verified security headers, disabled intake, cross-origin rejection, calculator interaction, public report rendering, clipboard copying and a 1200 × 630 PNG preview. A caught Zod dynamic-function probe initially triggered a CSP violation. Browser-side Zod now uses JIT-less mode and the repeated smoke test passed without calculator or report CSP violations. Synthetic report and rate-bucket counts were zero after cleanup. The production gate tests use mocked rate and budget RPCs; they do not establish live provider behavior.

The Supabase REST credentials cannot inspect PostgreSQL function definitions or run a reversible SQL transaction. The post-insert association failure was therefore not induced. The migration raises on a missing or mismatched returned association, which should roll back the statement transaction. Verify the installed definition and, if needed, exercise the failure in an isolated SQL transaction before relying on this path. No failure was injected into either project.

Run the statements in `supabase/audits/production-security.sql` separately in the intended project's SQL Editor. Expected results, in order

1. Fifteen rows for the five tables and three roles. RLS is enabled. Client table and column privileges are false; service-role privileges are true.
2. No rows for PUBLIC table grants.
3. The four RPCs and trigger function appear with invoker security and an empty search path. Anonymous and authenticated execution is false. The four RPCs allow service-role execution.
4. No rows for PUBLIC function execution.
5. No policies granting client access to these private tables. Review any returned policies before activation.
6. Constraints include the daily ceiling, nonnegative balances, keys and report/lead associations. Review their definitions against the migrations.
7. The report update prevention trigger is enabled and calls the immutability function.
8. One publication RPC row with both association checks true. This confirms definition markers, not an executed rollback test. A missing function causes the query to fail and needs investigation.

These SQL results remain a manual verification step; the successful REST publication does not prove installed function text or client-role privileges. Do not enable integrations until the production audit is reviewed.

## Live production smoke verification

The public deployment at https://token-wise-six.vercel.app/ returned 200 for the landing page and calculator. HTTP redirected to HTTPS with 308. CSP, HSTS, frame, MIME-sniffing, referrer and permissions headers were present. The report canonical and social image URLs used the production HTTPS origin.

One explicitly published synthetic report remains at https://token-wise-six.vercel.app/reports/3378f9c8-6297-45c3-a117-b74c49f074ed. A fresh Chrome profile loaded it without authentication. Its values matched the calculator and local deterministic engine. Its PNG preview returned 200 at 1200 × 630 with public max-age 3600. The report can be reviewed for cleanup by its exact ID. No cleanup or database changes were performed.

The live intake endpoint returned 404 DISABLED. Resend activation was not independently checked because submitting a lead or sending email was outside the smoke test. No environment variables or migrations were changed.

The mobile Lighthouse audit met the requested targets with performance 100, accessibility 95 and best practices 100. Review the flagged low-contrast small terracotta labels and the hero scroll link's accessible name. No application fixes were made during this verification.

## Production Gemini verification

The public landing page and calculator returned HTTP 200. The Describe with AI interface was available and manual calculation worked. The single authorized synthetic submission returned HTTP 404 DISABLED in 455 ms. No retry was made. The deployed intake gate did not allow extraction, so provider status, structured output and review/import behavior remain unverified in production.

The source requires the production activation switches, Vercel production context, a valid canonical HTTPS origin, Supabase configuration, a sufficiently long rate-limit secret and budget/model configuration. It also checks the request origin. Review those settings for the deployed production environment and deployment revision. The response alone does not identify which condition failed. Do not enable a provider or repeat a live request without separate approval.

No dedicated read-only production database connection was available. Budget reservation, reconciliation, usage and the $1 limit remain unverified against the live database. The mocked safeguard tests passed. No emails, leads or reports were submitted.

Mobile Lighthouse scored the landing page 100 performance, 100 accessibility and 100 best practices. The calculator scored 99, 100 and 100 respectively. The prior contrast and accessible-name findings passed in the deployed landing audit.

### Production Gemini retest

After the configuration review and redeployment, one authorized synthetic submission returned a reviewable workload in the production calculator. The UI success is consistent with the application’s HTTP 200 path. Direct network status and latency were unavailable. The imported workload calculated successfully only after manual confirmation. Browser warning and error logs were empty.

The deployed Git revision could not be independently verified without authorized Vercel access. No authorized read-only production database connection was available, so budget reservation, reconciliation, actual usage and the intended $1 limit remain unverified. No environment settings were changed and no additional extraction was attempted. The earlier 404 DISABLED result remains recorded above.

## Controlled production email verification — 2026-12-21

The landing page and calculator loaded. A single authorized report request returned a UI message that the save could not be confirmed. No retry was made. The browser showed no warning or error logs. The HTTP status, latency, report UUID, public report access and database delivery state could not be independently verified. The public GitHub Actions API returned 404. Review the production function logs and private lead delivery state with authorized access before any further submission. A timed-out request may still have reached the server.

The recipient supplied an email link after the request. It opened a Brevo tracking page displaying 404. The tracking link was not stored in this repository.

The direct report `58235945-c54f-48fc-852b-37a52a3b55b5` subsequently loaded publicly with matching financial values and no visible private contact information. The original form failure and tracking-link 404 remain unclassified. Review authorized production logs and delivery state before further testing.

## Step 10.7 email workflow follow-up

The production lead was accepted, its provider message ID was present, and Brevo recorded delivery. The direct public report loaded successfully. The earlier UI interruption and tracking-link 404 have no confirmed root cause. The lead route now requests a 60-second execution limit and the client waits 70 seconds. Verify that the deployment plan permits the configured duration. The direct report URL is visible in the email when publication was requested. Brevo may still rewrite links; account tracking settings have not been verified. No production settings were changed.

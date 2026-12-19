# Deterministic engine tests

## Run

```sh
npm test
npm run typecheck
npm run lint
npm run build
```

The engine tests use synthetic prices and the current catalog IDs so mathematical assertions remain stable when live provider prices change. Synthetic fixture values are test data only and are never written into the production catalog.

## Covered behavior

- Exact baseline input/output calculation and annualization.
- Multiple-workload aggregation.
- Frontier quality protection, task-specific exclusion of unrated complex-task models, quality-filtered downgrade and routing.
- Provider cache read/write expected cost.
- Partial batch eligibility.
- Partial routing on an explicitly assumed easy-request share.
- Separate hypothetical 20% commitment.
- No double attribution between full downgrade and partial routing.
- No cache/batch stacking where provider documentation has not verified compatibility (including Gemini implicit caching).
- Unavailable reasons for unverified feature rates/eligibility.
- No cheaper alternative, zero-token boundary, 0–100 percentages and nonnegative costs.
- Savings percent, annual savings, safe-integer/overflow rejection, deterministic JSON output and savings reconciliation.
- Context-window and published long-prompt price-threshold screening.
- Exact reproduction of the previously reported two-workload 98.58% sample using the current catalog values.
- DeepSeek Pro and Flash distinct model/pricing handling.
- A higher-list-price model winning only when its explicit batch rate makes the combined strategy cheaper; its method attribution nets a model cost increase against later discounts.

The suite does not benchmark model output quality or validate live provider invoices.

## LLM budget checks

The budget tests use mocked generation and storage. They cover conservative rounding, configuration, usage validation, exhaustion, simulated concurrent reservations, uncertain failures, reconciliation errors and route rejection without generation. They do not prove PostgreSQL locking or contact Gemini. Run the isolated PostgreSQL verification procedure in SUPABASE.md to check real concurrent transactions and the overrun freeze.

The remote verifier requires a separately provisioned disposable project. It checks concurrency, idempotency, unknown usage, previous-day attribution and discrepancy freezing. Its prerequisites and cleanup limitations are documented in SUPABASE.md.

On 2026-12-19 the remote verifier passed against the isolated `tokenwise-test` project. Twenty concurrent requests yielded ten reservations and ten rejections at a synthetic 100-microdollar limit. Exact-boundary admission, invalid limits, reconciliation idempotency, uncertain usage, previous-day attribution and discrepancy freezing passed. The developer confirmed restricted RPC execution permissions in both projects. Real UTC rollover remains untested. No Gemini requests were made.

## Secure lead capture

Mocked tests cover email normalization, optional fields, input limits, consent, CTA boundaries, server-side intent validation, idempotent retries, rate limiting and database failures. They verify that saved report requests await integration and do not claim delivery. No live lead records or Gemini requests are used by these tests.

On 2026-12-19, `verify-leads-remote.mjs` passed against the isolated test project using synthetic example.com records. It exercised the real handler and database for insertion, all three intents, server-side calculation, private snapshots, concurrent duplicate protection and persistent rate limiting. The outage check used an injected failure. Synthetic leads and rate-limit buckets were cleaned up. Client-role privileges require the read-only SQL checks in SUPABASE.md. No Gemini or budget operations were performed.

## Transactional email

Mocked tests cover report rendering and escaping, configuration, conditional claims, acceptance, rejection, uncertain outcomes, database update failures and user-facing messages. Automated tests never contact Resend. The database migration and actual provider acceptance require separate verification.

On 2026-12-19, `verify-email-state-remote.mjs` passed against the isolated test project with mocked sends. It checked concurrent claims, message ID persistence, failed and uncertain states, a simulated final-update failure and synthetic recovery, consent, and database constraints. The synthetic records were cleaned up. Client-role permissions remain subject to the read-only SQL checks in SUPABASE.md.

One approved live report was accepted by Resend. Its stored message ID and deterministic financial snapshot were verified in the isolated project. The recipient confirmed successful inbox delivery. Sending remains disabled locally.

## Public report snapshots

The report tests cover server-side calculation, strict input rejection, private-field exclusion, UUID validation, rate-limit and database failures, concurrent idempotency, and historical snapshot retrieval. External services are mocked. The headless `scripts/verify-report-layout.mjs` check uses a mocked publication response at desktop and 375px viewport widths and verifies that editing hides the stale link. No live report records, Gemini calls or emails are needed.

The opt-in `supabase/tests/verify-reports-remote.mjs` verification passed against the isolated test project. It checked unique UUIDs, concurrent idempotency, rejection of private and financial fields, stored figures against the deterministic engine, version persistence, immutable updates, retrieval and persistent rate limiting. A simulated database outage returned 503. Separate Chrome profiles verified publication confirmation, clipboard copying, unauthenticated retrieval, matching figures, privacy, stale-link invalidation and unchanged historical figures. Desktop and 375px layouts had no horizontal overflow. Synthetic reports and the verifier's rate bucket were cleaned up. Client-role grants still require the read-only SQL checks in SUPABASE.md. No live Gemini or email requests were made.

### Standalone public report

Rendering tests check stored historical figures and attribution, private-field stripping, heading structure and generic noindex metadata. Retrieval tests cover invalid and missing IDs, unsupported versions, malformed snapshots and database failures.

`node scripts/verify-public-report-layout.mjs` passed with synthetic fixtures in independent Chrome profiles at 1440, 768, 390 and 375px. It checked horizontal overflow, headings, private text exclusion, clipboard copying, a fresh session and browser PDF output with controls hidden. Set `CHROME_PATH` if Chrome is installed elsewhere. The fixture uses a temporary local copy of the page and does not contact Supabase, Gemini or Resend.


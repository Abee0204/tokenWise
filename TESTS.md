# Test verification

## Step 13.1 — 2026-12-21

The local suite passed 141 tests across 19 files. New checks cover distinct provider tiers, Kimi K3.1 Pro pricing and context, and exclusion of unverified Mistral cache discounts. The two-workload regression now reflects the conservative cache treatment. Lint passed with one existing unused-variable warning in the local verification script, and typecheck passed. Turbopack failed on sandbox loopback access (`EACCES`); the Webpack production build passed. No live provider or database requests were made.

## Step 11.1 local verification — 2026-12-21

`npm test` passed 137 tests in 18 files, including a new regression check that retired Together model IDs cannot be selected for new calculations. Lint passed with one existing unused-variable warning in the local verification script. Typecheck and `git diff --check` passed. Turbopack hit sandbox loopback permission and Google Fonts fetch errors. The Webpack production build passed. No live provider or database requests were made.

## Final local verification — 2026-12-21, before Step 11.1

`npm test` passed 136 tests across 18 files. The suite covers deterministic cost reconciliation, quality screening, extraction validation, budget and rate-limit boundaries, lead consent, email claims, report privacy and previews, and interrupted submissions. External providers and database calls in the default suite are mocked.

GitHub Actions runs lint, Next.js type generation, typecheck and tests on pushes to main, pull requests targeting main and manual dispatch. It uses Node 24, `npm ci`, lockfile caching, read-only contents permission and a 15-minute timeout. Superseded runs for the same ref are cancelled. The workflow requires no service credentials. Remote database verification scripts and live provider calls are intentionally excluded. Inspect failed steps in the repository's Actions tab. The workflow is defined in [ci.yml](.github/workflows/ci.yml).

Production observations and isolated database checks are recorded below. They are separate from the default suite. The Step 10.7 corrections have local regression coverage and have not been retested with a live email. The cause of the earlier response interruption and Brevo tracking-link 404 remains unconfirmed. Real UTC midnight rollover and the forced post-insert association rollback remain unverified.

## Brevo transactional email

The mocked Brevo suite covers provider selection, production configuration, concurrent claims, report links, rejection, timeouts and database update failure. Existing Resend tests remain in the suite. Automated tests never contact Brevo or Resend. One separately approved Brevo test to the configured sender returned HTTP 201 in 4,294 ms, and the user confirmed inbox delivery. Delivery to arbitrary recipients remains unverified.

The full suite passed 131 tests. Lint passed with one existing warning in the local verification script, and typecheck passed. The default Turbopack build failed on sandbox loopback permissions and Google Fonts access. The Webpack production build passed.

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
- Reconciliation of the two-workload sample using current catalog prices and conservative cache eligibility.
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

## Step 8.3 integration and regression review

The following checks were run in this session. The browser flow uses a temporary local app copy, synthetic report fixture and intercepted API responses. The isolated database checks use the distinct test project and synthetic records. No live Gemini or Resend requests were made.

| Scenario | Expected | Actual | Status | Infrastructure |
| --- | --- | --- | --- | --- |
| Landing navigation and FAQ keyboard | Calculator opens; one FAQ open at a time | Enter, switching and closing worked | Pass | Chrome, local |
| Manual entry and persistence | Valid inputs survive reload | Draft restored and calculation succeeded | Pass | Chrome, localStorage |
| AI extraction and review | Show loading, errors and editable inferred fields | Injected failure and successful draft reviewed and appended | Pass | Mocked API |
| Multiple workloads and stale state | Recalculate; hide stale share link after edits | Both workloads retained; stale notice and link removal observed | Pass | Chrome, local engine |
| Financial consistency | Matching totals and incremental attribution | Calculator, private lead snapshot, email, public snapshot and rendered figures agree; historical snapshot unchanged | Pass | Vitest, mocked storage and provider |
| Lead consent and feedback | Require consent; avoid false delivery or booking claims | Invalid submission blocked; failure, acceptance, consultation and price-drop messages checked | Pass | Chrome, mocked API |
| Public report interaction | Confirm publication, copy, open separately and print | Link copied; fresh profile loaded fixture; PDF generated | Pass | Chrome, mocked publication |
| Responsive layout | No horizontal overflow at requested widths | 1440, 1024, 768, 390 and 375px passed on landing, results and public view | Pass | Chrome, local |
| Lead insertion, duplicate protection and limits | Private insert; reject manipulation and excess requests | Concurrent duplicate and rate-limit checks passed | Pass | Isolated Supabase |
| Email state transitions | One claim; preserve failed and uncertain leads | Acceptance ID, duplicate claim, failure, uncertainty and recovery passed | Pass | Isolated Supabase, mocked Resend |
| Public storage and privacy | Unique immutable snapshot, idempotency, bounded requests | Stored figures, UUIDs, rejected private fields, immutable update and rate limiting passed | Pass | Isolated Supabase |
| Database outage and provider timeout | Fail closed; retain uncertain reservations | Injected outage returned 503; mocked timeouts retained reservations | Pass | Mocked failures |
| Atomic LLM budget | Reject over-budget and concurrent reservations | Simulated exact boundaries, concurrent rejection and reconciliation passed | Pass | Mocked; live re-test blocked to preserve frozen budget |
| Client database permissions | Anonymous and authenticated roles denied | Migration grants reviewed; no test client-role credentials or SQL connection available | Blocked | Verify read-only SQL in SUPABASE.md |
| Invalid report IDs and versions | Return unavailable page without exposing data | Invalid, missing, malformed and unsupported snapshots covered | Pass | Vitest, mocked storage |
| Credential exposure | No configured secrets or recognizable keys in tracked files | 109 files scanned, no matches; local sending and intake disabled | Pass | Local scan |
| Production build | Build successfully | Turbopack blocked by loopback EACCES and Google Fonts connectivity; Webpack passed with permitted access | Pass with fallback | Local build |

The final suite passed 106 tests. Lint, typecheck and `git diff --check` passed. The browser harness now tests error feedback and the three lead intents using synthetic responses.

### Verification issues and limits

Vitest previously discovered copied tests inside temporary `.next` fixture workspaces. The configuration now excludes build directories. The remote report verifier also gained bounded cleanup retries and a local exact-key recovery manifest under ignored `.verification` if cleanup fails. With a retained manifest, run the same verifier with `--confirm-isolated-project=<test-reference> --cleanup-manifest=<manifest-filename>` after checking the test project configuration.

An earlier run passed report assertions but two cleanup requests timed out. A read-only count found two recent rows matching the synthetic fixture. That run did not record their exact keys, so they were left untouched for manual review. The subsequent run passed with successful cleanup. No budget records or main-project records were modified.

## Step 9.1 social previews

The full suite passed 111 tests. Preview tests cover historical figures, formatting, dimensions, metadata privacy, trusted origins, and non-cacheable errors. `node scripts/verify-og-preview.mjs` passed against a temporary local Next.js fixture, checking PNG dimensions, zero and large values, error responses and rendered social metadata. No live providers or database were used.

Lint, typecheck and `git diff --check` passed. The default Turbopack build failed on sandbox loopback permissions and Google Fonts access. The Webpack production build passed with the required local connections and font access. The generated synthetic preview was inspected visually. External social platforms were not tested.

## Step 9.2 consented report emails

The suite passed 121 tests, including mocked publication, consent, URL validation, snapshot consistency, failure handling and delivery claims. The local Chrome fixture passed at 1440, 1024, 768, 390 and 375px and checked that publication consent starts unchecked and is submitted only after selection. Gemini and Resend were mocked or disabled.

The initial implementation used mocked database behavior. Subsequent isolated database verification is recorded below.

### Step 9.2 isolated database verification

The migration was verified against the separate test project using `supabase/tests/verify-consented-email-remote.mjs`. The final run passed schema availability, standalone email without publication, consented publication, concurrent duplicate claims, snapshot and link consistency, privacy, immutability, mismatched association rejection, report rate limiting and rejected report insertion. Resend was mocked; no Gemini or email provider requests were made.

An earlier run stopped during the report-limit scenario without capturing the precise cause. Read-only checks confirmed zero remaining records for its recorded IDs. The final run passed, and read-only counts for its exact lead, report and rate-bucket identifiers were all zero. The ignored `.verification/` manifest records those identifiers.

An association-update failure after insertion was not induced. Client-role execution privileges require the read-only SQL checks in SUPABASE.md. Database rollback on a rejected insert was verified; rollback after a failed lead update remains untested.

## Step 9.3 production readiness

The full suite passed 126 tests. Production gate tests use mocked rate limiting, budget RPCs and Gemini. They cover disabled or incomplete configuration, preview rejection, invalid budgets and models, reservation ordering, provider failure, origin checks and sender validation. No live providers or database writes were used.

### Final isolated and browser verification

The isolated consented-email verifier passed real Supabase publication, concurrent duplicate protection, financial consistency, privacy, immutability, mismatch rejection, rate limiting and rejected insertion. Resend was mocked. The target project and key were checked against the main configuration before writes. Exact synthetic record identifiers were cleaned up and read-only counts returned zero. No budget or main-project records were changed.

The production browser smoke test passed with a Webpack build, Chrome and the isolated database. It verified security headers, disabled intake, cross-origin rejection, calculator interaction, public report rendering, clipboard copying and PNG dimensions. An initial run detected a caught Zod dynamic-function probe blocked by CSP. Browser-side JIT-less mode removed the violation on the final run. The smoke test cleans up its exact synthetic report and rate bucket.

Production activation and budget ordering are covered by mocked tests. No live Gemini or Resend requests were made. Direct SQL access was unavailable, so installed guard text, actual role privileges and rollback after a forced association-update failure were not independently tested. Run the read-only queries in `supabase/audits/production-security.sql` in the SQL Editor. A successful publication alone does not prove the failure path.

The local Webpack production build and a loopback smoke test passed, including security headers, disabled intake and cross-origin rejection. The default Turbopack build failed on sandbox loopback permissions and Google Fonts access. The isolated guard migration was reported applied; its failure path remains untested as described above.


## Production smoke test

The live site at https://token-wise-six.vercel.app/ was tested with Chrome and one synthetic workload. One report was published with explicit consent at [3378f9c8-6297-45c3-a117-b74c49f074ed](https://token-wise-six.vercel.app/reports/3378f9c8-6297-45c3-a117-b74c49f074ed). It remains in production for review. No leads, emails or Gemini requests were submitted.

| Scenario | Expected | Actual | Status |
| --- | --- | --- | --- |
| HTTPS and navigation | Secure pages return 200 | HTTP redirects with 308 to HTTPS, landing and calculator return 200 | Pass |
| Branding | TokenWise title and icons | Title, favicon, SVG and Apple icon verified, no development indicator | Pass |
| Assets and headers | Assets load with security headers | 17 referenced JS, CSS and font assets returned successfully, security headers present | Pass |
| Calculator | Validate, add, duplicate, remove, calculate and reset | All actions worked, draft survived reload and edits marked results stale | Pass |
| Responsive layout | No overflow at 1440, 1024, 768, 390 and 375px | Landing, calculator and report passed width checks, mobile menu opened with Enter | Pass |
| Financial consistency | Match deterministic engine and stored report | $140.66 current, $1.91 optimized, $138.75 monthly savings, $1,665.01 annual savings, 98.6% reduction | Pass |
| Public report | Separate session, copy and print | Published report returned 200, separate profile loaded it, clipboard and print PDF succeeded | Pass |
| Report privacy | No contact or internal workload data | No email-like strings in rendered HTML, synthetic input contained no contact data | Pass |
| OG and social metadata | HTTPS canonical URL and valid image | 1200 × 630 PNG returned 200 with public max-age 3600, correct figures, absolute OG and Twitter image URLs, noindex | Pass |
| Invalid requests | Reject invalid IDs and payloads | Invalid and nonexistent report IDs returned 404, cross-origin report and lead POSTs returned 403, invalid payloads returned 400 | Pass |
| Provider boundaries | Disabled intake and no live sends | Intake returned 404 DISABLED, no provider calls made | Pass |
| Resend production state | Confirm disabled delivery | No lead submitted and no production environment access | Blocked |
| Credentials | No recognizable secrets in public bundles | 17 public assets scanned with no matches for checked secret patterns | Pass |
| Browser diagnostics | No console errors, hydration warnings or CSP violations | No errors, warnings, failed resources or CSP events recorded in tested flows | Pass |

The report was retrieved through the application after publication. Direct database access was not used, so database row contents and grants were not independently inspected. No production records were deleted. The exact synthetic report ID above identifies the sole record created for this test.

A single mobile Lighthouse 13.9.1 audit scored performance 100, accessibility 95 and best practices 100. All targets were met. Lighthouse flagged 16 contrast nodes, mainly small terracotta labels, and a label/content mismatch on the hero scroll link. These remain open for review. The audit report is stored locally in the ignored .verification directory.

Screenshots [desktop](docs/screenshots/production-landing-1440.png), [mobile](docs/screenshots/production-landing-390.png), [calculator](docs/screenshots/production-calculator-1440.png), [mobile report](docs/screenshots/production-report-390.png), [OG preview](docs/screenshots/production-og-preview.png).

### Accessibility follow-up

The two production Lighthouse findings were addressed locally. Small landing-page terracotta labels now use #d29a70, with contrast ratios of 6.48:1 on espresso and 5.65:1 on the secondary surface. The hero scroll link's accessible name includes its visible label.

A mobile Lighthouse run against the local Webpack production build scored performance 99, accessibility 100 and best practices 100. Color contrast and label-content-name-mismatch both passed. This change has not been deployed. The synthetic production report 3378f9c8-6297-45c3-a117-b74c49f074ed remains in place.

The seven production screenshots and the production smoke-test sections of TESTS.md and DEPLOYMENT.md were reviewed for private information. No contact details or recognizable credentials were found in the review.

## Continuous integration

The GitHub Actions workflow in .github/workflows/ci.yml runs on pushes to main, pull requests targeting main and manual workflow dispatch. It uses Node.js 24 LTS on Ubuntu, caches npm's package data using package-lock.json and has a 15-minute timeout. A newer run cancels an in-progress run for the same workflow and ref. The GitHub token has read-only repository contents permission.

The workflow runs npm ci, npm run lint, npx next typegen, npm run typecheck and npm test. Type generation supplies the Next.js route types and next-env.d.ts in a clean checkout. The Vitest suite includes mocked cross-layer integration tests. Gemini, Resend and Supabase are not contacted by these tests. Provider activation flags are disabled in the workflow and no production or test database credentials are supplied.

Remote Supabase verification scripts, live Gemini and Resend checks, and browser/deployment smoke tests remain separate, explicitly authorized procedures. They are excluded from the default CI job.

To inspect a failure, open the repository's Actions tab, select CI and the relevant run, then expand the failed job and step. Reproduce with Node.js 24 using the commands above. Manual runs are available through Run workflow once the workflow exists on the default branch.

A clean local copy passed npm ci, lint, type generation, typecheck and all 126 tests. The YAML parsed successfully. GitHub Actions execution has not yet been verified.

## Production Gemini verification

One synthetic intake submission through the deployed calculator returned HTTP 404 with DISABLED in 455 ms. No second submission was made. The browser displayed no console warnings or CSP violations, and manual calculation worked before the attempt. Two earlier invalid payload checks also returned DISABLED before validation.

The deployed gate prevented extraction. No successful structured response, source indicators, editable review, import or post-review calculation could be verified live. GPT-4o is absent from the local catalog and should remain unresolved until a user selects a supported model. The mocked intake, budget, production security and rate-limit suites passed 38 tests across five files.

No authorized read-only production database connection was available. Reservation creation, reconciliation, actual usage and the configured $1 limit could not be verified directly. No provider response or charge was observed.

Mobile Lighthouse 13.9.1 results

| Page | Performance | Accessibility | Best practices |
| --- | --- | --- | --- |
| Landing | 100 | 100 | 100 |
| Calculator | 99 | 100 | 100 |

The deployed landing page passed color contrast and label-content-name-mismatch. Both pages met all requested targets.

### Production Gemini retest

The landing page and calculator loaded in the browser. One authorized synthetic submission using the catalog's GPT-6.3 Astra produced a reviewable workload. The review showed OpenAI, GPT-6.3 Astra, 10,000 monthly requests, 1,200 input tokens, 300 output tokens, 20% repeated prefix and 30% batch eligibility as explicit. Chat was inferred with an explanation, and Good enough was explicit. No fields were unresolved in this example.

The review offered append and replace. After confirming replacement of the empty draft, the calculator showed the imported values and waited for Calculate savings. The resulting estimate showed $216.00 current monthly cost, $2.95 optimized monthly cost, $213.05 monthly savings and $2,556.64 annual savings. Browser warning and error logs were empty.

The successful UI response is consistent with the handler's HTTP 200 success path. Direct network status and request latency were not exposed by the browser tooling. No raw response body was captured. No authorized read-only production database connection was available to verify reservation, reconciliation, usage or the intended $1 daily limit. No retry, email, lead or public report was submitted.

### Controlled production Brevo report request — 2026-12-21

The production landing page and calculator loaded. One authorized synthetic manual calculation showed $216.00 current monthly cost, $2.95 optimized cost, $213.05 monthly savings and $2,556.64 annual savings. Email and public-link consent were selected for one submission.

The form displayed “We could not confirm the save.” No retry was made. Browser warning and error logs were empty. The browser did not expose the HTTP status or latency. Lead persistence, report publication, Brevo acceptance and the report UUID remain unverified. No authorized read-only production database connection was available. The public GitHub Actions API returned 404, so the latest run status could not be verified.

The recipient subsequently supplied a link from the email, indicating inbox receipt. The Brevo tracking destination displayed a 404 page. No tracking token was retained.

The recipient then supplied direct report ID `58235945-c54f-48fc-852b-37a52a3b55b5`. The public page loaded without authentication and displayed the same $216.00 current cost, $2.95 optimized cost, $213.05 monthly savings and $2,556.64 annual savings. No contact information or private workload names appeared in the rendered page. Browser warning and error logs were empty.

## Step 10.7 email workflow regression

The prior production investigation confirmed an accepted lead, a stored provider message ID, a Brevo delivery event and a working associated public report. The browser interruption and tracking-link 404 remain unclassified. The timeout explanation is a hypothesis.

Local regression tests cover lost and malformed responses, confirmed rejections, stable submission IDs, concurrent submission guards and consented direct URL visibility in both email formats. Provider calls are mocked. No live email or Gemini requests were made for this change.

The local suite passed 136 tests across 18 files. Lint passed with one existing unused-variable warning in `.verification/production-gemini-once.mjs`. Type checking and the Webpack production build passed. The default Turbopack build failed on sandbox loopback access and Google Fonts fetches. No production retest was performed.

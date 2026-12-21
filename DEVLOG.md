# TokenWise development log

This technical timeline draws on the repository's Git history, [BUILD_LOG.md](BUILD_LOG.md) and [ARCHITECTURE.md](ARCHITECTURE.md). Dates below follow recorded commits and the build log. The build log remains the record of reported working hours and daily reflections.

## December 15–16 — Assignment and start

The assignment arrived on the evening of December 15. The build log records no development work on either day. The first repository commits are dated December 17.

## December 17 — Calculator and deterministic engine

- Initialized Next.js and TypeScript, then added the six-provider pricing catalog and multi-workload calculator (`d686ecc`, `3b5d1c7`). React Hook Form and Zod validate inputs, and localStorage preserves drafts.
- Established the Espresso Brown editorial design (`284bab6`) and implemented deterministic cost optimization (`5038173`). Model changes, batching, caching and routing receive incremental savings attribution. The hypothetical commitment scenario stays separate to avoid double counting.
- Reviewed pricing and quality eligibility, including DeepSeek pricing and long-prompt safeguards. The build log records 28 passing engine tests. The dashboard and conditional CTAs were completed after an interrupted coding session (`d69e789`). Real-browser checks resolved the apparent localStorage issue seen in earlier testing.

## December 18 — Structured intake and shared infrastructure

- Added server-side Gemini extraction (`8b274ff`) and editable review (`97dec2b`). An initial DNS failure was traced to restricted network access. A subsequent HTTP 400 was resolved after simplifying the structured schema; schema complexity remains the likely explanation, without a confirmed provider rejection detail.
- Kept missing quantities unresolved and required review before calculation. Gemini extracts inputs; the TypeScript engine calculates costs.
- Added Supabase infrastructure (`5a5aa53`) and atomic PostgreSQL rate limiting with HMAC-hashed IP identities (`498b421`). The build log records 5 allowed and 15 blocked requests in a 20-request concurrency check. RPC permission checks were subsequently confirmed.
- Fixed the FAQ accordion to allow one open item (`bed7510`). The recorded test count reached 64.

## December 19 — Budget, leads, email and public reports

- Added atomic daily LLM reservations and usage reconciliation (`4a4a65e`). Uncertain provider outcomes retain their reservation. The application ceiling is $5 per UTC day; dedicated credentials are needed for application accounting to cover all usage.
- Added validated private lead capture (`8b40d4b`) and Resend report emails with atomic delivery claims (`90b659a`). Provider acceptance and inbox delivery are tracked as distinct outcomes.
- Added immutable public report snapshots and share links (`0eec771`), followed by the standalone report dashboard (`6910da3`). The public allowlist excludes contact details and private workload names. Snapshot values remain fixed when catalog prices change.
- Added cross-layer financial and integration tests (`cd697a0`). The build log records 106 passing tests and a controlled email whose inbox receipt was confirmed. Actual UTC-midnight rollover remained untested.

## December 20 — Sharing previews and production safeguards

- Added dynamic Open Graph previews (`0ed093f`) and consent-based publication in report emails (`9b5346a`). Publication consent is separate from email consent.
- Hardened production security and deployment configuration (`797f1b2`), then updated branding and removed starter assets (`7e672b8`, `12af69d`). A Zod compatibility issue was corrected under the production CSP.
- Addressed accessibility findings and documented production checks (`5ce3e3b`). Added GitHub Actions lint, typecheck and tests (`d539010`). The build log records 126 passing tests.

## December 21 — Production checks and final corrections

- The post-midnight build-log continuation records mobile Lighthouse scores of 100/100/100 for the landing page and 99/100/100 for the calculator, in performance/accessibility/best-practices order. One Gemini intake attempt returned HTTP 404 `DISABLED` before a provider call. The exact failing configuration was unconfirmed. Later production intake was verified and documented (`3c25579`).
- Added Brevo as a configurable alternative after encountering Resend sender-domain restrictions (`8d18a64`). Delivery claims and duplicate protection remain in place. A controlled Brevo test confirmed inbox receipt. A production report request also exposed an uncertain client response and a tracking-link issue; the correction (`32aa175`) preserved submission IDs and added the visible direct URL. The original interruption cause remains unconfirmed, and the correction has not been verified with another live email.
- Finalized assignment documentation and removed retired Together models (`b789ccc`). The subsequent coverage review (`54e35a7`) added Kimi K3.1 Pro, classified DeepSeek V4 Pro as flagship and excluded unverified Mistral caching discounts. The resulting catalog has 18 entries across six providers. DeepSeek lacks a verified distinct mid-tier entry.
- The latest documented local suite passed 141 tests. Lint and typecheck passed. Turbopack encountered sandbox loopback permissions; the Webpack production build passed. The captioned demo and production screenshots document the application. No customer interviews were conducted, and no customer validation is claimed.

## Remaining verification boundaries

See [TESTS.md](TESTS.md), [SUPABASE.md](SUPABASE.md) and [DEPLOYMENT.md](DEPLOYMENT.md) for the distinction between mocked tests, isolated database checks and production observations. The forced report-association rollback and actual midnight budget rollover remain unverified. Git history alone does not establish deployment revision or working hours.

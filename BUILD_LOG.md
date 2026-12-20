## Day 1 — 2026-12-15

**Hours worked:** 0

**Shipped today:** None. The assignment arrived in the evening.

**Learned:** No development work was done.

**Stuck on:** Nothing recorded.

**Tomorrow:** No development planned.

## Day 2 — 2026-12-16

**Hours worked:** 0

**Shipped today:** None.

**Learned:** No development work was done.

**Stuck on:** Nothing recorded.

**Tomorrow:** Begin development of TokenWise.

## Day 3 — 2026-12-17

**Hours worked:** Approximately 7, excluding breaks.

**Shipped today:**

- Initialized the Next.js and TypeScript project and set up the GitHub repository.
- Researched official pricing for six providers and documented the model catalog and pricing sources.
- Built a responsive multi-workload calculator with React Hook Form, Zod validation and localStorage persistence.
- Designed the Espresso Brown editorial landing page.
- Implemented the deterministic cost engine with task-specific quality screening, model downgrade recommendations, caching, batching, partial routing and a separate hypothetical commitment scenario.
- Added incremental attribution to prevent double counting.
- Audited the engine, corrected DeepSeek pricing and strengthened long-prompt safeguards, quality eligibility and discount-stacking rules.
- All 28 unit tests passed.
- Completed the responsive results dashboard with cost and savings charts, workload recommendations, alternative comparisons and conditional Meterline CTAs.
- Browser checks confirmed persistence and dashboard behavior on desktop and mobile.
- AI coding assistance helped implement and review the work.

**Learned:**

- Keep financial calculations deterministic so future LLM intake can be validated separately.
- Official pricing sources matter when rates or discount rules differ.
- Quality tiers are heuristics and need validation on real workloads.
- Incremental attribution, regression tests and independent audits help catch overlapping savings.
- Consistent visual design makes the report easier to follow.
- Git history and existing source files helped recover the interrupted dashboard work.

**Stuck on:**

- The first landing page felt too generic, so the design was revised around the Espresso Brown editorial theme.
- Browser testing limitations initially made localStorage appear broken; real-browser checks confirmed persistence.
- Provider pricing discrepancies and uncertain quality equivalence required conservative rules.
- Uniform quality requirements limit routing opportunities.
- Coding-agent usage limits interrupted the dashboard, and work resumed without discarding existing changes.
- The default Turbopack build hit loopback permission errors in the agent environment. The webpack production build succeeded; the default build remains unverified in an environment that permits those connections.
- Booking and notifications remain unavailable.

**Tomorrow:**

- Plan Gemini API integration through a server-side LLM route for natural-language workload intake.
- Extract structured JSON, validate responses with Zod, flag inferred fields and let users review and edit before calculation.
- Keep manual input as a fallback.
- Document prompt engineering in PROMPTS.md and add LLM response validation tests.

## Day 4 — 2026-12-18

**Hours worked:** 5

**Shipped today:**

- Integrated the Gemini SDK for server-side structured workload extraction.
- The initial DNS failure came from restricted network access. A later generation returned HTTP 400.
- Simplifying the response schema led to a successful HTTP 200 extraction with validated values and inference metadata. Schema complexity was the likely cause, but the exact rejection reason remains unconfirmed.
- Added the AI intake interface, editable review and manual calculator import.
- Set up Supabase server access, database types and migrations. The tables and rate-limit migration were applied in Supabase.
- Added persistent IP-based limits using atomic PostgreSQL operations and HMAC-SHA256 hashing.
- Live verification produced 5 allowed and 15 blocked requests out of 20 concurrent calls, and confirmed window renewal.
- The automated suite grew from 28 to 64 passing tests.
- Improved the FAQ accordion UX by allowing only one question to remain expanded at a time.

**Learned:**

- Keep provider schemas simple and validate their contents locally.
- Test database concurrency against PostgreSQL as well as mocking the application boundary.
- AI coding assistance helped with implementation and debugging, including separating network failures from generation errors and simplifying the schema.

**Stuck on:**

- The migration restricts RPC execution to the server role, and the server credentials called it successfully. Direct verification of deployed PUBLIC, anon and authenticated privileges was initially pending because the dashboard required sign-in and no direct database connection was configured. Those execution permissions were subsequently verified.
- Turbopack hit sandbox loopback permission errors; Webpack production builds succeeded.
- Gemini remains development-only until the daily spending cap is implemented and verified.

**Tomorrow:**

- Implement and verify the atomic $5 daily LLM spending cap.
- Build lead capture backend and interface.
- Integrate Resend transactional email.
- Add public report storage and shareable URLs.
- Run backend integration tests.

## Day 5 — 2026-12-19

**Hours worked:** Approximately 5.5 hours, excluding breaks.

**Shipped today:**

- Implemented atomic daily LLM spending limits with conservative cost reservations and usage reconciliation.
- Verified concurrent budget reservations against an isolated Supabase database.
- Implemented secure lead capture with consent, persistent rate limiting, server-side financial recalculation and duplicate protection.
- Integrated Resend transactional email delivery with branded HTML and plain-text reports.
- Implemented atomic email delivery claims, idempotency and failure recovery.
- Successfully sent one controlled real report email and confirmed inbox delivery.
- Implemented immutable, versioned public report storage with secure UUID-based sharing.
- Built a standalone public report dashboard with financial charts, recommendations, alternatives, assumptions, clipboard copying and print/PDF support.
- Completed comprehensive integration and regression testing across the application.
- Increased the automated test suite from 64 to 106 passing tests.
- Updated EMAIL.md, SUPABASE.md and TESTS.md with implementation decisions and verification results.
- AI coding assistance supported implementation, debugging and verification. Automated provider tests used mocks.

**Learned:**

- Atomic database operations are essential for enforcing spending limits and preventing duplicate submissions under concurrency.
- Conservative cost reservations protect against uncertain provider usage, while reconciliation releases unused reservations.
- Provider acceptance of an email does not guarantee inbox delivery.
- Email idempotency and uncertain delivery states require careful recovery strategies to prevent duplicate messages.
- Immutable report snapshots preserve historical financial accuracy even when model prices change.
- Public report serialization must explicitly exclude private and confidential information.
- Integration testing reveals cross-layer consistency and infrastructure issues that isolated unit tests may miss.

**Stuck on:**

- Turbopack production builds encountered sandbox loopback permission and font access errors. Webpack production builds passed.
- Actual UTC midnight budget rollover remains untested, although previous-day attribution passed.
- Two recent rows in the isolated test database matched the synthetic report fixture after cleanup timed out. They were left untouched because their exact identifiers were unavailable.
- Final client-role database permission verification remains outstanding where not already manually confirmed.
- Production email delivery to arbitrary recipients requires a verified sending domain.
- Email links to public reports remain deferred pending explicit publication consent and a trusted canonical URL.
- Production Gemini and Resend sending remain disabled pending final configuration and security review.

**Tomorrow:**

- Implement dynamic Open Graph images and Twitter/X card metadata.
- Connect public report links to transactional emails with explicit publication consent.
- Complete production security and database permission verification.
- Configure production Gemini and email delivery.
- Deploy the application to Vercel.
- Implement GitHub Actions CI.
- Perform production smoke testing and Lighthouse audits.
- Continue mandatory assignment documentation and customer conversations.

## Day 6 — 2026-12-20

**Hours worked:** Approximately 5–6 hours, excluding breaks.

**Shipped today:**

- Implemented dynamic 1200 × 630 Open Graph report images and Twitter/X metadata.
- Integrated optional public report publication into transactional report emails, with explicit consent and private lead associations.
- Hardened production security, environment gates, canonical origin validation, security headers and database association safeguards.
- Fixed a Zod compatibility issue with the production Content Security Policy.
- Added a custom TokenWise favicon, browser metadata and branding.
- Removed the Next.js development indicator.
- Deployed TokenWise to Vercel at [https://token-wise-six.vercel.app/](https://token-wise-six.vercel.app/).
- Configured production environment variables.
- Completed production smoke testing covering calculator functionality, financial reconciliation, persistence, public reports, OG previews, responsive layouts and security.
- Improved terracotta text contrast to 6.48:1 and 5.65:1 and corrected the hero link's accessible name.
- Added GitHub Actions CI for automated lint, typecheck and tests. The workflow commit was pushed at 23:45 IST.
- Maintained 126 passing automated tests.

**Learned:**

- How dynamic Open Graph images and social metadata work.
- How to safely associate public reports with private customer records.
- How production environment variables and deployment security gates interact.
- How CSP restrictions can affect browser-side validation libraries.
- How Lighthouse identifies accessibility issues and how WCAG contrast ratios guide color choices.
- How to configure automated CI and perform production smoke testing.
- How to use AI coding assistance for implementation, debugging and verification while reviewing changes and maintaining ownership of engineering decisions.

**Stuck on:**

- Production transactional email delivery remains blocked by sender-domain verification.
- Turbopack builds encountered sandbox permission and font-related errors, although Webpack production builds passed.
- The forced database rollback scenario has not been directly verified.
- Production Gemini activation and final verification remain outstanding.

**Tomorrow:**

- Complete production Gemini activation and verification.
- Resolve transactional email delivery.
- Complete all mandatory assignment documentation.
- Conduct and document three genuine customer conversations.
- Prepare README screenshots and record the demo video.
- Audit repository history for secrets before making the repository public.
- Verify the final deployment and CI status.
- Complete the assignment submission.

## Post-midnight continuation — 2026-12-21

**Hours worked:** No additional hours recorded.

**Shipped today:**

- Recorded final mobile Lighthouse scores for the landing page: performance 100, accessibility 100, best practices 100.
- Recorded calculator scores of 99, 100 and 100 respectively. The deployed landing page passed the contrast and accessible-name checks.
- Remote CI was reported successful after the workflow push. The exact run timestamp was not independently available.

**Learned:**

- The intake security gate can return DISABLED before contacting Gemini, even when both activation flags are set.

**Stuck on:**

- One authorized production intake submission returned HTTP 404 DISABLED in 455 ms. The security gate rejected it before Gemini was called. The exact failing configuration remains unconfirmed, no provider spending was verified, and no retry was made.

**Tomorrow:**

- Review the deployed production configuration and revision before any further authorized Gemini verification.

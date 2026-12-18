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

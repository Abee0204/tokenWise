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
**Shipped today:** Initialized the Next.js and TypeScript project and set up the GitHub repository. Researched official pricing for six providers and documented the model catalog and pricing sources. Built a responsive multi-workload calculator with React Hook Form, Zod validation and localStorage persistence. Designed the Espresso Brown editorial landing page. Implemented the deterministic cost engine with task-specific quality screening, model downgrade recommendations, caching, batching, partial routing and a separate hypothetical commitment scenario. Added incremental attribution to prevent double counting. Audited the engine, corrected DeepSeek pricing and strengthened long-prompt safeguards, quality eligibility and discount-stacking rules. All 28 unit tests passed. Completed the responsive results dashboard with cost and savings charts, workload recommendations, alternative comparisons and conditional Meterline CTAs. Browser checks confirmed persistence and dashboard behavior on desktop and mobile. AI coding assistance helped implement and review the work.
**Learned:** Keep financial calculations deterministic so future LLM intake can be validated separately. Official pricing sources matter when rates or discount rules differ. Quality tiers are heuristics and need validation on real workloads. Incremental attribution, regression tests and independent audits help catch overlapping savings. Consistent visual design makes the report easier to follow. Git history and existing source files helped recover the interrupted dashboard work.
**Stuck on:** The first landing page felt too generic, so the design was revised around the Espresso Brown editorial theme. Browser testing limitations initially made localStorage appear broken; real-browser checks confirmed persistence. Provider pricing discrepancies and uncertain quality equivalence required conservative rules. Uniform quality requirements limit routing opportunities. Coding-agent usage limits interrupted the dashboard, and work resumed without discarding existing changes. The default Turbopack build hit loopback permission errors in the agent environment. The webpack production build succeeded; the default build remains unverified in an environment that permits those connections. Booking and notifications remain unavailable.
**Tomorrow:** Plan Gemini API integration through a server-side LLM route for natural-language workload intake. Extract structured JSON, validate responses with Zod, flag inferred fields and let users review and edit before calculation. Keep manual input as a fallback. Document prompt engineering in PROMPTS.md and add LLM response validation tests.

# Assignment documentation audit

Reviewed December 21, 2026. Word counts use Unicode letter/number words, treating hyphenated words as one and excluding fenced code. Counts include headings unless individual answers are specified. Requirements follow the supplied brief and retrospective questions. No assignment PDF was found in the repository.

| Deliverable | Assignment requirement | Status | Words | Missing information | Remaining action |
| --- | --- | --- | --- | --- | --- |
| README.md | Product, live URL, 3 screenshots, demo placeholder, setup, stack, environment, decisions | Complete | 580 | Demo video pending Step 12 | Add video link after recording |
| ARCHITECTURE.md | Diagram, flows, rationale, engine, integrations, security, cost, 10k reports/day | Complete | 730 | Scale plan is unmeasured | Load-test before committing capacity |
| BUILD_LOG.md | Six dated entries with hours and mandatory fields | Complete | 1,575 | No additional hours recorded after midnight | Preserve recorded hours and dates |
| RETRO.md | Exact five questions, 150–400 words each, confirmed scores | Draft for author review | 161 / 170 / 166 / 159 / 155 per answer | Personal narrative requires review; no input-specific HTTP 400 reproducer recorded | Confirm reflections before submission |
| TESTS.md | Latest tests, CI, production evidence and limitations | Complete | 3,928 | Latest email corrections lack a live retest | Keep limitation explicit |
| PRICING_SOURCES.md | Audit catalog prices against official sources and dates | Complete with restrictions | 1,951 | Two retired Together models have historical prices only | Recheck availability before adding replacements |
| MODEL_TIERS.md | Task eligibility, evidence and judgments | Complete | 1,010 | No task-specific benchmark validation | Evaluate on representative workloads |
| PROMPTS.md | Actual prompt, schema, validation and observed failures | Complete | 579 | Original HTTP 400 detail unavailable | Retain likely-cause qualification |
| GTM.md | Target, channels, 100-user plan, Meterline channel, week one | Complete | 397 | No measured traction | Validate hypotheses with users |
| UNIT_ECONOMICS.md | Value, margins, CAC, funnel and 18-month ARR path | Complete | 356 | No actual contract or conversion data | Replace assumptions when measured |
| CUSTOMER_CONVERSATIONS.md | Transparent interview record | Incomplete | 19 | No interviews conducted | Conduct genuine interviews if required |
| LANDING_COPY.md | Word limits, CTA, illustrative proof, FAQ accuracy | Complete | 591 | Updated copy is local until deployed | Verify after a separately approved deployment |
| METRICS.md | North Star, 3 inputs, instrumentation, pivot, DAU rationale | Complete | 321 | Proposed events are not instrumented | Implement only after privacy review |
| .github/workflows/ci.yml | Main pushes, PRs, manual run, safe lint/typecheck/tests | Config reviewed | — | No new remote run checked in this pass | Inspect Actions after pushing |

## Verification

- `npm test` passed 137 tests in 18 files locally. Lint passed with one existing warning and typecheck passed. The Webpack production build passed after Turbopack encountered sandbox loopback and font-fetch errors.
- The documented system prompt and JSON schema match the TypeScript exports. Local Markdown links and code fences were checked. Screenshot paths exist and production images were inspected during Step 11.
- The CI workflow uses Node 24, `npm ci`, lockfile caching, read-only contents permission and a 15-minute timeout. Default tests use mocks and exclude remote verification scripts.
- Together lists both removed models for December 18 serverless retirement. Historical reports retain their stored values. Old calculator drafts using either model require a new selection.
- The latest email corrections have not been tested with a live send. The cause of the original response interruption and Brevo tracking-link 404 remains unconfirmed.
- No interviews, deployments, provider requests or database writes were performed in this pass.

# TokenWise landing page copy and design notes

## Hero

**Headline:** Stop guessing AI costs. (4 words)

**Subheadline:** Understand your AI spending, compare model pricing and discover practical ways to reduce your API costs. (16 words)

**Primary CTA:** Analyze my workload ↗ `/calculator`

**Secondary CTA:** See how it works → `#how-it-works`

**Supporting text:** Free to use · No account required · Based on published pricing

The cost analysis preview uses HTML and CSS, not a screenshot. Every figure and line item in it is illustrative layout data, not a live TokenWise calculation or a customer result.

## Social proof

No social proof is included. TokenWise has no represented customer endorsements, testimonials, partnerships or usage statistics.

## FAQ

### Is TokenWise free to use?

Yes. The workload form and deterministic cost estimates are available without an account. Calculator drafts are saved in this browser.

### How accurate is this?

Results are estimates based on catalog prices and explicit assumptions. Real invoices can differ due to long-prompt distribution, provider tier, region, cache misses, contract terms and price changes. Model quality tiers are screening heuristics, not equivalent-output guarantees.

### Is my data stored?

Calculator drafts are saved in this browser's localStorage. Optional AI extraction sends your description to Gemini when enabled. Consultation, price-drop and report requests save contact details privately; report requests also save the analysis. Report emails use Brevo when configured, or the selected alternative provider. Publishing requires separate consent, and anyone with the report link can view the public snapshot. Clearing browser site data removes the local draft.

### Which AI providers are supported?

The catalog includes OpenAI, Anthropic, Google Gemini, Mistral, DeepSeek and Together AI. Inclusion in the catalog does not imply a partnership or endorsement.

### Will switching models affect output quality?

It can. The engine uses task-specific quality heuristics, not prompt-level benchmarks. Test any candidate with representative workloads and your own quality checks before switching production traffic.

## Design and implementation notes

- The Espresso Brown palette uses a dark espresso base, warm text, muted olive controls, terracotta details and thin brown dividers. No white surfaces, gradients, glow or stock imagery are used.
- Instrument Serif is used for editorial headings, DM Sans for interface copy and IBM Plex Mono for prices and data labels. Next.js `next/font` self-hosts optimized font files at build time.
- The hero analysis panel and architectural diagrams are built with semantic HTML, CSS and inline line art. Their example costs ($2,400 current, $1,560 optimized, $840 monthly, $10,080 annual and 35%) are explicitly illustrative arithmetic, not engine results.
- The calculator's React Hook Form, Zod validation, model catalog, provider-dependent model list, workload actions and localStorage schema remain the source of workload data for the deterministic results dashboard.
- The engine estimates baseline and optimized costs from catalog prices and documented assumptions. Quality screens are heuristics; provider bills, cache hits and real output quality are not guaranteed. Commitment is a separate hypothetical scenario. Users can explicitly publish a server-stored report.
- Footer links point to real sections, the calculator, and the existing GitHub repository. No fake legal or social links were added.

## Assignment copy audit — 2026-12-21

The visible headline has 4 words and the subheadline has 16. Both meet the 10- and 25-word limits. The primary CTA opens the calculator. The cost preview is labelled illustrative and the page contains no testimonials or social-proof claims.

The FAQ covers price accuracy, data storage, supported providers and quality limitations. The data-storage answer names Brevo and the configured alternative, explains private lead storage and distinguishes public publication consent. The native single-open accordion is unchanged.

See [ARCHITECTURE.md](ARCHITECTURE.md) for the full request flow.

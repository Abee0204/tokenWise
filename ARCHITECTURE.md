# TokenWise architecture

TokenWise is a Next.js App Router application with a deterministic TypeScript cost engine. The browser owns the editable draft; server routes validate all requests that cross the persistence or provider boundary.

## Components

```mermaid
flowchart TD
  Browser[Calculator and report UI] --> Local[Browser localStorage]
  Browser --> Intake[POST /api/intake]
  Browser --> Leads[POST /api/leads]
  Browser --> Reports[POST /api/reports]
  Intake --> Controls[Rate limit and budget RPCs]
  Controls --> DB[(Supabase PostgreSQL)]
  Intake --> Gemini[Gemini structured extraction]
  Leads --> Engine[Deterministic engine]
  Reports --> Engine
  Engine --> Snapshot[Allowlisted report snapshot]
  Snapshot --> DB
  Leads --> DB
  Leads --> Email[Brevo or Resend]
  Reader[Public link visitor] --> Page[/reports/id and preview/]
  Page --> DB
```

## Request and data flows

1. Manual entries are validated with React Hook Form and Zod. Drafts persist in localStorage. The browser calculates estimates without a provider call.
2. Optional AI intake sends a description to the server. The route checks configuration, origin, input length and persistent rate limits, reserves budget in PostgreSQL, then calls Gemini once. The adapter requests JSON and validates it with Zod and catalog rules. The user reviews and edits before calculation. Missing numbers remain unresolved.
3. Lead requests are validated and recalculated on the server. Private contact details and snapshots are stored in Supabase. An atomic claim permits one email attempt. Brevo or Resend receives an HTML and plain-text summary. Acceptance and actual inbox delivery are separate events.
4. Publishing requires explicit consent. The server calculates from validated workloads, creates an immutable allowlisted snapshot and returns an unlisted UUID link. A consented lead publication associates the report transactionally with the private lead. A failed email leaves the report intact.
5. The public page and its Open Graph preview read the stored snapshot. Historical values are never recalculated against the current catalog. Social metadata uses the configured canonical origin.

## Calculation and technology choices

The engine multiplies monthly requests by average input and output tokens and their per-million prices. It compares quality-eligible models, then attributes incremental batch and cache savings. Partial routing uses an assumed easier-request share. A hypothetical 20% commitment is reported separately. The engine checks that attributed changes reconcile to the difference between baseline and optimized cost.

TypeScript and Zod keep browser and server contracts aligned. PostgreSQL provides transactions and shared counters across server instances. Supabase supplies the managed database and server-only client. Gemini handles language extraction, leaving financial arithmetic reproducible. Next.js serves the UI, APIs and native image previews from one deployment.

## Security and privacy

RLS and restricted grants protect private tables. Server credentials bypass RLS and must remain server-only. RPC execution is restricted to the service role. The server hashes trusted platform IP information with HMAC-SHA256 before rate-limit storage. Request size limits, origin checks and fail-closed database handling protect billable routes.

The application reserves a conservative maximum Gemini cost before generation. Unknown usage retains the reservation; reconciliation is atomic and a discrepancy can freeze further requests. The daily ceiling is $5 in microdollars, with a lower configurable limit. This is application accounting, so use a dedicated key and provider billing controls.

Public snapshots omit contact information, raw descriptions, private workload names and internal workload IDs. Links are unlisted and accessible to anyone possessing them. No public listing is provided. Email consent and publication consent are separate. See [SUPABASE.md](SUPABASE.md) and [EMAIL.md](EMAIL.md).

## Cost and latency

Manual calculations run locally and incur no LLM request. Intake adds rate-limit and budget RPCs, a Gemini request with a 25-second timeout, and reconciliation. Email requests include sequential database operations and an eight-second provider timeout. The lead route declares a 60-second maximum and the client waits up to 70 seconds. An interrupted response may still have been processed.

Gemini reservations use the model input ceiling and maximum output allowance, including thinking. The current reservation is 274,432 microdollars; confirmed usage releases unused capacity. Pricing assumptions and limitations are in [PRICING_SOURCES.md](PRICING_SOURCES.md). Provider billing and external traffic are outside the application's accounting.

## Scaling to 10,000 reports per day

This is a capacity plan, not a measured throughput claim. Ten thousand reports per day averages about 0.116 reports per second. A tenfold peak would be about 1.16 per second. At an assumed 50 KB per snapshot, storage would grow by roughly 500 MB per day before indexes and backups.

Measure snapshot size, database latency, concurrency and connection usage under an isolated load test first. Keep report reads cached by immutable ID, index report IDs and expire rate-limit buckets. Monitor transaction contention on shared counters and budget rows. Partition or archive records when measured growth warrants it. Add a durable email queue only if synchronous latency becomes a bottleneck, retaining atomic claims and uncertain outcomes. Define retention and deletion policies before collecting larger volumes of leads. The Gemini daily cap remains independent of report volume.

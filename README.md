# TokenWise

TokenWise estimates AI API costs and identifies optimization options using a deterministic pricing and quality-screening engine. Teams can enter workloads manually or review a Gemini-assisted extraction, then inspect recommendations and optionally publish an unlisted report.

**Live:** [TokenWise](https://token-wise-six.vercel.app/)

## Production screenshots

### Landing page

![TokenWise landing page on desktop](docs/screenshots/production-landing-1440.png)

### Calculator

![TokenWise calculator on desktop](docs/screenshots/production-calculator-1440.png)

### Shared report

![TokenWise public report on desktop](docs/screenshots/production-report-1440.png)

![TokenWise calculator on mobile](docs/screenshots/production-calculator-390.png)

## Demo video

Watch the [captioned product walkthrough](docs/demo/tokenwise-demo.mp4) (3 minutes 18 seconds, 1280 × 720). It shows manual calculation, the AI intake interface, an existing public report and its social preview. It does not submit a live Gemini extraction or send an email.

The recording predates the catalog correction from 17 to 18 models.

The [narration script](docs/demo/NARRATION.md) and [storyboard](docs/demo/STORYBOARD.md) accompany the silent video.

## Features

- Multi-workload calculator with validation and local draft persistence.
- Catalog-based estimates across 18 models and six providers, quality-screened model alternatives, caching, batching and routing scenarios. Five providers cover all three catalog tiers; DeepSeek currently has only two verified distinct models.
- Optional Gemini extraction with editable, source-labelled fields.
- Private lead capture and opt-in transactional report emails through Brevo or Resend.
- Unlisted, immutable report snapshots with copy, print and social preview support.
- Persistent rate limits and atomic application-level Gemini budget reservations.

## Stack

Next.js App Router, React, TypeScript, React Hook Form, Zod, Supabase/PostgreSQL, Google Gen AI SDK, Brevo and Resend, Vitest, ESLint and GitHub Actions.

## Local development

Install Node.js 24 LTS and npm, then run

```sh
npm ci
cp .env.example .env.local
npm run dev
```

Open [localhost:3000](http://localhost:3000). On PowerShell use `Copy-Item .env.example .env.local`. Manual calculations need no credentials. Database-backed actions require a Supabase project with the migrations applied and a rate-limit secret. AI and email are disabled by default.

```sh
npm run lint
npm run typecheck
npm test
npm run build
```

## Configuration

Set these server-side values in `.env.local` for local use or Vercel's environment settings. Never commit secrets.

| Variables | Purpose |
| --- | --- |
| `TOKENWISE_PUBLIC_URL` | Trusted HTTPS origin, or localhost in development |
| `SUPABASE_URL`, `SUPABASE_SECRET_KEY` | Server database connection; `SUPABASE_SERVICE_ROLE_KEY` is a legacy alternative |
| `RATE_LIMIT_SECRET` | Dedicated random HMAC secret, at least 32 bytes |
| `GEMINI_INTAKE_ENABLED`, `GEMINI_PRODUCTION_ENABLED` | Explicit activation switches |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Dedicated key and supported model |
| `GEMINI_DAILY_BUDGET_MICROUSD` | Application budget, 1–5,000,000 microdollars |
| `EMAIL_PROVIDER` | `brevo` or `resend`; no automatic failover |
| `BREVO_ENABLED`, `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, `BREVO_SENDER_NAME`, `BREVO_SENDER_VERIFIED` | Brevo sending and verified sender configuration |
| `RESEND_ENABLED`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `RESEND_SENDER_VERIFIED` | Alternative Resend configuration |

## Deployment

Follow [DEPLOYMENT.md](DEPLOYMENT.md) for Vercel setup, security checks and rollback. Apply migrations in order from `supabase/migrations/` to the intended project and review [SUPABASE.md](SUPABASE.md) before activating integrations. Set the canonical origin to the actual deployed HTTPS domain. Keep provider switches off until credentials, permissions and billing controls have been reviewed.

## Decisions

1. **Deterministic calculations.** The same workload and catalog produce the same estimate. Gemini only extracts inputs, which users review before calculation.
2. **Quality screening.** Task-specific tiers restrict candidate models. They cannot establish output equivalence, so users still need workload evaluations.
3. **Incremental attribution.** Model changes, batch and cache savings are attributed in sequence to avoid double counting. The hypothetical commitment scenario stays separate.
4. **Immutable snapshots.** Reports retain their original prices and estimates. Publishing creates a new unlisted link, which anyone possessing it can open.
5. **Database-enforced controls.** PostgreSQL coordinates rate limits and budget reservations across instances. This adds a database dependency to billable actions.
6. **Conservative email recovery.** Atomic claims and uncertain states avoid automatic duplicate sends after ambiguous failures. This can require manual investigation.
7. **Explicit sharing consent.** Private lead data stays separate from allowlisted public snapshots. An emailed summary can be requested without publishing.

See [ARCHITECTURE.md](ARCHITECTURE.md), [TESTS.md](TESTS.md), [PRICING_SOURCES.md](PRICING_SOURCES.md) and [EMAIL.md](EMAIL.md) for details.

# Transactional report email

Report email is opt-in. The lead handler saves the validated, server-computed snapshot before attempting delivery. Consultation and price-drop requests never send email or subscribe recipients to marketing.

## Configuration

Set these server-only variables in `.env.local` or the deployment's secret settings.

| Variable | Purpose |
| --- | --- |
| `RESEND_ENABLED` | Set exactly `true` to enable sending. Defaults to disabled. |
| `RESEND_API_KEY` | Resend sending key. Keep it out of source control and client variables. |
| `RESEND_FROM_EMAIL` | Sender such as `TokenWise <reports@your-verified-domain.com>`. |

In development, an omitted sender defaults to `TokenWise <onboarding@resend.dev>`. Resend's testing sender is restricted to the account owner's email address. For other recipients, verify a sending domain in Resend and configure a sender on that domain. The testing domain is rejected outside development. Domain verification and DNS setup are manual.

## State and failure handling

Report requests start in `pending`. With sending enabled and valid configuration, a conditional database update claims the row as `sending` before calling Resend. The lead UUID forms the idempotency key. A successful API response stores the message ID and changes the state to `accepted`. This means the provider accepted the request, not that the recipient received it. No delivery webhook is implemented.

Definite client rejections become `failed`. Timeouts, network errors and ambiguous responses become `uncertain`. A failed final database update may leave the row in `sending` or already `accepted`. A crash after claiming can also leave `sending`. Neither `sending` nor `uncertain` is automatically reclaimed. When available, a restricted server error log records the lead and provider UUIDs after an acceptance update failure. Check the database and Resend dashboard before deciding on recovery. A lead remains saved when email fails.

Resend retains idempotency keys for 24 hours and requires the same payload for a repeated key. The database claim remains the primary duplicate protection beyond that window. There is no background retry worker. Disabled or invalid configuration leaves requests pending and tells the user delivery is unavailable. Historical `awaiting_integration` rows are eligible for a claim only if their original submission is repeated; there is no bulk sending.

## One controlled live test

After explicit approval, apply the migration to the intended database, set the registered Resend account email as the recipient, and configure the local testing sender and `RESEND_ENABLED=true`. Restart `npm run dev` so environment changes load. Calculate a synthetic workload with $50–$1,000 monthly savings, request the report once, and check the UI and Resend dashboard for acceptance. Disable `RESEND_ENABLED` and restart afterward. Never repeat an uncertain request until the provider history has been checked. No real email is sent by automated tests.

See [Resend Node.js](https://resend.com/nodejs/) and [idempotency keys](https://resend.com/changelog/idempotency-keys).

## Verification on 2026-12-19

The isolated database passed concurrent claim and deduplication checks, acceptance ID persistence, failed and uncertain outcomes, and recovery of a stranded `sending` row to `uncertain`. The database rejected acceptance without a message ID and a report delivery state on a non-report lead. These checks used mocked provider responses. Synthetic records were removed.

One explicitly approved live test used the Resend testing sender and the registered account recipient. The provider accepted the request, the isolated database stored the message ID, and the snapshot matched the deterministic engine. The recipient subsequently confirmed successful inbox delivery. The test submission ID is `188f1494-9a63-4073-8b39-3ccac717455d`. The test lead remains in the isolated project for review. No retry was made.

Sending was enabled only in the one-shot test process. The local configuration remains `RESEND_ENABLED=false`. Do not rerun `supabase/tests/send-one-report.mjs` after this test. Its explicit approval flag, isolated-project check, fresh submission ID check and one-request network guard are safeguards for future separately approved tests.

Production requires a verified sending domain and a sender on that domain. The testing sender cannot deliver to arbitrary recipients. Production delivery also needs an operational process for pending and uncertain requests and, if delivery confirmation is needed, verified provider webhooks.

## Public report links

Report email consent currently covers the standalone email only. The email flow does not publish a report or include a public link. Publishing makes the snapshot accessible to anyone with the link, so email consent alone is insufficient.

To add links safely, introduce a separate, optional publication consent explaining link access. After consent, create an allowlisted snapshot through the existing rate-limited, idempotent publication path, associate the resulting ID privately with the submission, and use a configured, validated canonical application origin to build the URL. Never derive an email URL from an untrusted request host. Persist the association before claiming email delivery, reuse it on retries, and keep the standalone email available if publication fails. Test consent refusal, duplicate submissions, URL validation and publication failure before enabling the feature. No report links are sent by the current email integration.

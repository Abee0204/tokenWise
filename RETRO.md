# Retrospective

These reflections are a draft interpretation of the project record for the author to review. The self-assessment scores were supplied by the author.

## The hardest bug you hit, and how you found it: what you suspected, what you tried, what worked.

The hardest integration issue was the Gemini generation request returning HTTP 400. I first investigated network access because an earlier attempt had failed at DNS resolution in the coding environment. Model metadata and token-count requests later succeeded, which narrowed the investigation to generation itself. Those checks established connectivity and model visibility, but they did not validate the generation schema.

The original response schema repeated a value, source and explanation object for each field. I compared the request configuration with the provider guidance and simplified the schema to flat nullable values and a list of inferred fields. I also removed unnecessary generation settings. Local Zod checks retained the bounds, catalog checks and source consistency rules.

One subsequent live extraction returned HTTP 200 and produced a reviewable workload. Schema complexity was the likely cause of the earlier rejection, although the exact provider validation message was unavailable. The useful lesson was to test each boundary separately and keep the explanation proportional to the evidence.

## A decision you reversed during the week, and what changed your mind.

I initially selected Resend for transactional report emails. The testing sender was useful for a controlled delivery, but sending to arbitrary recipients required a verified sending domain. That restriction mattered for the intended report workflow, and the project did not have a verified domain available for that use.

I evaluated Brevo as an alternative that could use a verified sender. A restricted transactional API key and the configured sender were tested with one approved message. The API returned HTTP 201, and the recipient confirmed inbox receipt. A later production report request also had a stored provider message ID and an accepted lead state. Brevo recorded delivery.

I kept Resend as an explicit alternative rather than adding automatic fallback. The existing database claim prevents concurrent submissions from sending twice, and an uncertain provider result is not safe to resend automatically. The production tracking link still returned 404 even though the direct report worked. The cause remains unconfirmed, so the email now includes the direct URL as copyable text with publication consent.

## How your intake prompt evolved: show one input that broke an early version and how you fixed it.

The early failure was at the schema and generation boundary. I do not have a recorded description that independently reproduces it. The HTTP 400 therefore cannot be attributed to a particular sentence or workload. The original response format repeated nested field metadata and included more constraints than the provider needed.

The revised prompt treats the description as untrusted data and supplies the supported catalog identifiers and task values. It asks for flat values and an explanation for each inferred field. Explicit values are distinguished from inferences, and missing values remain unresolved. Request volumes and token counts must be stated or unambiguously normalized. The model must not fill missing percentages with zero.

The successful December 18 check extracted an OpenAI model, 10,000 monthly requests, 1,200 input tokens and 300 output tokens. Chat was inferred with an explanation, while quality and percentages remained unresolved. Users can edit the result before submitting the calculator. Costs are calculated by the deterministic engine, keeping financial arithmetic outside the prompt.

## How you used AI coding tools: which ones, for what, what you didn't trust them with, and one time they were wrong and you caught it.

I used ChatGPT for planning, architectural discussions, implementation prompts and reviewing risks. Codex assisted with implementation, debugging, tests and documentation. My role included configuring services, choosing the visual direction, reviewing decisions, approving controlled provider tests and deploying the application. The implementation benefited from coding assistance, and the project record documents that assistance.

I did not treat generated code or explanations as sufficient evidence of correctness. For example, the initial browser checks made localStorage appear broken during AI-assisted development. I caught that mistaken interpretation by checking in a real browser, where persistence worked. The testing environment had limited what could be observed.

I also relied on deterministic tests and isolated database checks for financial attribution and concurrency. Provider prices, quality eligibility and cache compatibility required source review. The email workflow showed why a successful provider response and actual inbox delivery need separate verification. For future work I would record sanitized evidence at each boundary and review uncertain outcomes before retrying.

## Self-rating from 1 to 10 on discipline, code quality, design sense, problem-solving, and product thinking, with one sentence of reasoning each.

These are my ratings for the week, based on the development record and the work still outstanding.

- **Discipline — 7/10.** The start was delayed, followed by focused development and documented progress across the six daily entries, with some final verification and submission work still to complete.
- **Code quality — 8/10.** Typed contracts, deterministic calculations, security safeguards and automated tests provide useful coverage, while real provider behavior and some database failure paths still have limitations.
- **Design sense — 9/10.** The Espresso Brown editorial direction gives the product a distinct identity, with responsive layouts and accessibility checks informing the final contrast and navigation improvements.
- **Problem-solving — 8/10.** Investigating structured output, pricing differences, infrastructure constraints and transactional email required checking evidence across several layers, with some root causes still unconfirmed.
- **Product thinking — 7/10.** The workflow makes cost assumptions and quality trade-offs visible and includes a commercial path, but genuine customer interviews and measured conversion data remain outstanding.

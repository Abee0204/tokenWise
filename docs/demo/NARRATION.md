# TokenWise demo narration

Approximate timing follows the screen recording. Read at a measured pace and leave short pauses while the page moves. The AI scene shows the input and explains the review step. It does not submit a new live extraction.

## 0:00–0:15 · Introduction

This is TokenWise, a free LLM cost optimizer I built for developers, engineering teams and founders. The landing page introduces the workflow, and the main action takes me to the calculator. I can start with my own usage estimates without connecting an AI provider or entering an email address.

## 0:15–0:45 · Workloads

I’m setting up a synthetic support workload with ten thousand monthly requests, twelve hundred input tokens and three hundred output tokens. I can select the provider, model, task and quality requirement, then specify repeated input and how much traffic can wait for a batch. I’ve added a second profile so the analysis can compare different usage patterns.

## 0:45–1:16 · AI intake

There’s also a plain-English entry option. I can start with an example and edit the description. Gemini can turn that description into a draft, but the draft needs review before it goes into the calculator. The review distinguishes explicit, inferred and unresolved fields. Missing quantities need my input. I’m returning to the manual profiles here without sending a new request.

## 1:16–2:02 · Results

Now I calculate the estimate. The figures shown come from the deterministic optimization engine and the saved pricing catalog. In this example, the current monthly estimate is $314.00 and the optimized estimate is $4.09. The displayed monthly savings are $309.91, with $3,718.98 estimated annually. These are modeled results under the selected assumptions, not a guarantee.

The comparison and breakdown show where the modeled savings come from. I can inspect the workload recommendations and the quality and pricing trade-offs. The committed-capacity scenario is a separate illustration, so it isn’t added to the primary savings total.

## 2:02–2:34 · Sharing

The email request is optional. Publishing a link requires a separate choice, and the sharing panel explains what becomes visible. I’m opening an existing public report here. It is a different saved example, so its figures reflect its own immutable snapshot. The report excludes contact details. Its social preview uses those same stored values.

## 2:34–3:10 · Engineering

The application uses Next.js and TypeScript. Gemini helps extract structured inputs, while the financial engine stays deterministic. Supabase stores private records and versioned public snapshots. Brevo handles transactional email, with delivery claims and duplicate protection. Rate limits and atomic budget reservations protect the server-side integrations. The local suite passed 137 tests. CI and Lighthouse results need to be checked against the deployed revision when preparing a release.

## 3:10–3:18 · Closing

That’s TokenWise. You can try the calculator at token-wise-six dot vercel dot app.

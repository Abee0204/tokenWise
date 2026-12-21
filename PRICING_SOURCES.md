# TokenWise model pricing catalog sources

**Currency:** USD per 1 million tokens unless noted.
**Catalog checked:** 2026-12-17, with targeted coverage and cache review on 2026-12-21.
**Pricing files:** `src/lib/tokenwise/model-catalog.ts`.
**Engine:** `src/lib/tokenwise/engine/`.

Prices are the catalog's listed API rates. They are reference estimates, not quotes. Prices and eligibility can change; users should re-check provider terms before purchasing. `null` or `unverified` means the engine does not apply that feature's discount. DeepSeek is modeled at its published peak rates because the form does not collect request time.

## Official sources reviewed

- [OpenAI API pricing](https://developers.openai.com/api/docs/pricing) and [prompt caching](https://developers.openai.com/api/docs/guides/prompt-caching): list, cached-input, cache-write and Batch/Flex rates are model-specific. Requests above 272,000 input tokens use long rates for input and output. Because the engine does not model this tier or request-length distribution, OpenAI workloads whose average input exceeds the threshold are rejected rather than priced at standard rates. Average-token inputs below the threshold still cannot reveal a tail of longer requests. Regional/service-tier rates are outside the form.
- [Anthropic Claude pricing](https://platform.claude.com/docs/en/about-claude/pricing) and [prompt caching](https://platform.claude.com/docs/en/build-with-claude/prompt-caching): cache write/read tiers and model-specific minimum prompt lengths are listed. The docs state cache and batch modifiers stack. Haiku 5.5 prompts over 100,000 tokens use higher rates; this engine rejects those selected-model estimates and excludes such alternatives until the price tier is modeled. Batch is applied only to the entered eligible request share.
- [Gemini Developer API pricing](https://ai.google.dev/gemini-api/docs/pricing) and [context caching](https://ai.google.dev/gemini-api/docs/caching): paid-tier rates and batch rates differ from free tier. Gemini 4 uses implicit caching only and documents a 4,096-token minimum. The reviewed official material did not establish that cache and batch treatments combine on the same traffic, so the engine does not stack them. The pricing page announces a change effective 2027-01-12; the current catalog is checked before that date, so its existing prices are used for this snapshot. Cache storage and service tier may affect actual billing.
- [Mistral model pricing](https://docs.mistral.ai/inference/pricing?currency=usd), [prompt caching](https://docs.mistral.ai/inference/conversations/advanced/prompt-caching) and [batch processing](https://docs.mistral.ai/inference/batch-processing): cache reads require a model-specific verified rate; batch is 50% off for the documented Batch API. Regional inference is a 10% premium. Documentation does not clearly establish combining the cache-read and batch treatments for all entries; TokenWise does not stack them.
- [DeepSeek model pricing](https://api-docs.deepseek.com/quick_start/pricing/) and [provider change log](https://api-docs.deepseek.com/updates/): `deepseek-flash` and `deepseek-v4-pro` are distinct API models. Peak prices are $0.30/$1.20/$0.006 cached input for Flash and $1.32/$3.96/$0.044 cached input for Pro; the engine uses these peak rates. Off-peak rates are half. Batch pricing is not published for the selected first-party models, so batching is unavailable. Cache-hit timing/minimum assumptions are not sufficiently specified for the form, so engine cache estimates are unavailable for DeepSeek.
- [Together AI model pricing](https://www.together.ai/pricing) and [Batch Inference](https://www.together.ai/batch-inference): batch discounts apply to selected model IDs; eligibility for the catalog's selected entries is unverified, so batching is unavailable. The December 21 [deprecation check](https://docs.together.ai/docs/deprecations) removed two retired models from the active catalog. Automatic best-effort cache behavior is not modeled without a verified minimum/hit policy.

## Engine pricing rules

1. Standard baseline cost is `monthly requests × average tokens × USD per million / 1,000,000`, separately for input and output.
2. Batch uses the catalog's explicit per-model batch input/output rates only on `batchEligiblePercent` of requests. No generic discount is inferred.
3. Cache estimates apply only to repeated input-prefix tokens, never output. The engine uses a documented provider minimum and catalog read price. If a cache-write price exists, it uses the shortest listed TTL; otherwise, first writes are conservatively charged at standard input price.
4. A 50% cache-hit ratio is an explicit scenario assumption, not a guarantee. Repeated prefixes can miss due to provider-specific key matching, minimum size, lifetime, and request timing.
5. Cache and batch are stacked only for OpenAI and Anthropic, where official pricing lists or documents the combined treatment. Gemini is not stacked because reviewed official sources did not establish how those modifiers combine. Elsewhere, batch traffic receives batch rates and caching is applied only to remaining real-time traffic.
6. Commitment is a separate hypothetical scenario: 20% off the baseline model's list-price traffic. It is not stacked with downgrade, routing, cache or batch. It is not actual pricing; commitments can have minimum-spend and unused-capacity risk.
7. Only one model-selection strategy wins per workload: full replacement and partial routing are compared as alternatives. They are never attributed together.
8. Savings are attributed incrementally in this order: model selection/routing at list rates, eligible batch reduction, then cache reduction on traffic where cache is compatible. A higher list-price model selected for lower verified batch/cache prices can produce a negative model-selection attribution (cost increase) offset by subsequent discounts. Commitment remains a separate hypothetical alternative and is excluded from optimized totals and savings attribution.
9. The engine checks that baseline minus optimized cost equals the net sum of attributed cost changes. Usage values and derived token totals must remain safe integers; currency calculations retain JavaScript floating-point precision until display.

## Unresolved limitations

- No provider guarantees the modeled cache-hit rate; users should treat caching output as a scenario, not a forecast.
- Standard-price long-prompt tiers are not modeled: OpenAI prompts above 272,000 input tokens and Claude Haiku 5.5 prompts above 100,000 input tokens are rejected for the selected model and excluded as alternatives. Average inputs below these thresholds cannot reveal the proportion of requests above a threshold.
- DeepSeek peak rates overstate costs for requests made off peak; the form does not request a schedule.
- The form has only average input/output token counts, not request-length distributions, service tier, region, modality, tool-token, image, grounding, or provider-plan inputs. Long-prompt outlier charges and non-token charges are excluded from estimates; a selected model is rejected only when the entered average already exceeds its known standard-rate threshold.
- Together AI model-specific batch eligibility remains unverified. Qwen4 Max and Qwen3.8 Flash were removed from the active catalog after the December 18 serverless retirement.
- Commitment assumptions are illustrative only. Actual contract terms and utilization are not modeled.

## Source recheck — 2026-12-21

Most entries retain their December 17 verification date. The targeted December 21 review updates the affected entries and adds Kimi K3.1 Pro. This recheck compares the listed standard text rates, cache rates and batch rates against the linked official pages. Values below are USD per million tokens. A match on a price page does not establish model access or a particular account's invoice.

| Catalog model | Input / output | Cache read; writes when listed | Batch input / output | Recheck |
| --- | --- | --- | --- | --- |
| GPT-6.3 Astra | 8 / 40 | 0.4; 10, 20 | 4 / 20 | OpenAI short-context rates match |
| GPT-6.1 Terra | 1 / 5 | 0.05; 1.25, 2.5 | 0.5 / 2.5 | OpenAI short-context rates match |
| GPT-6 Luna | 0.1 / 0.5 | 0.01; 0.125, 0.25 | 0.05 / 0.25 | OpenAI short-context rates match |
| Claude Fable 5.2 | 8 / 40 | 0.2; 10, 16 | 4 / 20 | Anthropic base and batch match |
| Claude Opus 5.5 | 4 / 20 | 0.2; 5, 8 | 2 / 10 | Anthropic base and batch match |
| Claude Sonnet 5.5 | 2 / 10 | 0.1; 2.5, 4 | 1 / 5 | Anthropic base and batch match |
| Claude Haiku 5.5 | 0.1 / 0.5 | 0.01; 0.125, 0.2 | 0.05 / 0.25 | Matches up to 100k input tokens |
| Gemini 4 Carbon | 4 / 20 | 0.2 | 2 / 10 | Google paid tier matches |
| Gemini 4 Neon | 3 / 15 | 0.15 | 1.5 / 7.5 | Google paid tier matches |
| Gemini 4 Hydrogen | 1.5 / 7.5 | 0.075 | 0.75 / 3.75 | Google paid tier matches |
| Mistral Large 4 | 0.7 / 2.1 | 0.07 | 0.35 / 1.05 | Standard and cache listed; batch follows documented 50% discount |
| Mistral Small 4 | 0.15 / 0.6 | Unverified | 0.075 / 0.3 | No model-specific cached rate in current table; batch 50% |
| Ministral 3 (3B) | 0.1 / 0.1 | Unverified | 0.05 / 0.05 | No model-specific cached rate in current table; batch 50% |
| DeepSeek V4 Pro | 1.32 / 3.96 | 0.044 | — | Peak rates match |
| DeepSeek V4.1 Flash | 0.3 / 1.2 | 0.006 | — | Peak rates match |
| Together Qwen3.5 9B | 0.17 / 0.25 | — | — | Together pricing matches |
| Together DeepSeek V4.1 Flash 1214 | 0.24 / 0.96 | 0.0048 | — | Together pricing matches |
| Together Kimi K3.1 Pro | 2 / 10 | 0.20 | — | Standard and cached rates listed; US-only inference is 1.25× |

## Coverage review — 2026-12-21

[DeepSeek's model list](https://api-docs.deepseek.com/api/list-models/) and [pricing](https://api-docs.deepseek.com/quick_start/pricing/) list Pro and Flash as distinct first-party models. Pro is classified as flagship and Flash as smallest. The legacy chat/reasoner names are aliases, so no distinct mid-tier was verified. Peak rates are used throughout.

[Together's available models](https://docs.together.ai/docs/serverless/models) and [Kimi K3.1 Pro pricing guide](https://www.together.ai/blog/kimi-k3-1-pro-api) identify the serverless model `moonshotai/Kimi-K3.1-Pro`, with a 1,048,576-token context window. Standard input/output rates are $2/$10 per million, cached input $0.20. US-only inference costs 1.25× and reasoning tokens count as output. Batch eligibility and a cache minimum were not established for this model, so the engine does not estimate those discounts.

[Mistral's current pricing table](https://docs.mistral.ai/inference/pricing?currency=usd) shows no cached rate for Small 4 or Ministral 3 (3B). The [general caching guide](https://docs.mistral.ai/inference/conversations/advanced/prompt-caching) describes a 10% default, but does not establish eligibility for these entries. Their cache savings are excluded until model-specific support is verified. Large 4 retains its explicitly listed rate.

## Together retirement check — 2026-12-21

The [Together deprecation list](https://docs.together.ai/docs/deprecations) lists `Qwen/Qwen4-Max` and `Qwen/Qwen3.8-Flash` for serverless removal on December 18, 2026. Neither is listed for on-demand dedicated endpoints. Their [model pages](https://www.together.ai/models/qwen4-max) [also show](https://www.together.ai/models/qwen3-8-flash) serverless unavailability.

| Removed model | Historical input / output | Historical cache read | Evidence |
| --- | --- | --- | --- |
| Qwen4 Max | 1.50 / 4.50 | 0.075 | [Together announcement](https://www.together.ai/blog/qwen4-max) lists these rates, streaming-only requests and thinking billed as output |
| Qwen3.8 Flash | 0.15 / 0.47 | Unverified | [Together changelog](https://docs.together.ai/docs/changelog) records these rates; no cache rate established |

These are historical prices. The models were removed from the active catalog and cannot be selected or recommended for new calculations. No replacement price was inferred. Existing published snapshots retain their original values. No live inference or billing check was performed.

## TokenWise Gemini intake budget

Verified 2026-12-19 against [Gemini Developer API pricing](https://ai.google.dev/gemini-api/docs/pricing#gemini-3.1-flash-lite), [model limits](https://ai.google.dev/gemini-api/docs/models/gemini-3.1-flash-lite) and [thinking limits](https://ai.google.dev/gemini-api/docs/thinking#token-limits). Standard paid text rates for `gemini-3.1-flash-lite` are $0.25 per million input tokens and $1.50 per million output tokens, including thinking.

The intake path accepts text only, one candidate, no tools or explicit cached resources, and 8,192 maximum output tokens. It reserves against the full 1,048,576-token model input limit for the combined system prompt, user input and schema, plus the full output allowance. This deliberately reserves 274,432 microdollars per request. No token-counting request is made. Actual usage is rounded up to whole microdollars using the reported prompt, candidate and thought counts. Cached input is charged at the full input rate for accounting purposes. Unexpected modalities, tools, tiers or inconsistent usage cause an accounting error and freeze further reservations.

Review these rates and limits when changing models, request configuration or provider pricing. Unsupported models are rejected. Provider invoices, taxes, price changes and usage outside this application can differ from the estimate. Keep the key dedicated to TokenWise and configure a provider-side billing limit where available.

The current system prompt is 3,189 UTF-8 bytes and the serialized output schema is 1,117 bytes at the December 19 audit. These sizes are not token counts. The input ceiling covers the entire accepted model input. A tighter byte-to-token estimate lacks a published tokenizer/framing guarantee. Token counting can omit response-schema overhead, so its result alone is not a proven upper bound. See the [token counting documentation](https://ai.google.dev/gemini-api/docs/tokens) and [Google developer discussion](https://discuss.ai.google.dev/t/need-authoritative-preflight-fit-guarantee-for-counttokens-vs-generatecontent-with-audio/191312).

The minimum budget to admit one request on an empty UTC day is 274,432 microdollars. Two simultaneous full reservations require 548,864 microdollars. A $1 daily limit is a practical development starting point; actual confirmed usage releases unused capacity. The limit is subject to model pricing and provider-reported usage, and reservations are attributed to their starting UTC day.

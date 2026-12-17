# Deterministic engine tests

## Run

```sh
npm test
npm run typecheck
npm run lint
npm run build
```

The engine tests use synthetic prices and the current catalog IDs so mathematical assertions remain stable when live provider prices change. Synthetic fixture values are test data only and are never written into the production catalog.

## Covered behavior

- Exact baseline input/output calculation and annualization.
- Multiple-workload aggregation.
- Frontier quality protection, task-specific exclusion of unrated complex-task models, quality-filtered downgrade and routing.
- Provider cache read/write expected cost.
- Partial batch eligibility.
- Partial routing on an explicitly assumed easy-request share.
- Separate hypothetical 20% commitment.
- No double attribution between full downgrade and partial routing.
- No cache/batch stacking where provider documentation has not verified compatibility (including Gemini implicit caching).
- Unavailable reasons for unverified feature rates/eligibility.
- No cheaper alternative, zero-token boundary, 0–100 percentages and nonnegative costs.
- Savings percent, annual savings, safe-integer/overflow rejection, deterministic JSON output and savings reconciliation.
- Context-window and published long-prompt price-threshold screening.
- Exact reproduction of the previously reported two-workload 98.58% sample using the current catalog values.
- DeepSeek Pro and Flash distinct model/pricing handling.
- A higher-list-price model winning only when its explicit batch rate makes the combined strategy cheaper; its method attribution nets a model cost increase against later discounts.

The suite does not benchmark model output quality or validate live provider invoices.


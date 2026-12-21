# Product metrics

## North Star

Measure the number of completed, reviewable optimization reports per week. Count a report once when a user submits valid workloads and receives a calculation. This captures the product's core value without assuming that every estimate leads to a purchase. Exclude development and synthetic checks.

## Input metrics

1. **Calculator start-to-completion rate.** Divide completed calculations by calculator starts. Inspect validation failures to identify confusing fields.
2. **Recommendation engagement.** Measure the share of completed reports where a user opens a workload analysis or examines alternatives. This helps assess whether the estimates are useful enough to inspect.
3. **Consented consultation requests.** Count successful consultation requests and divide by completed reports. Keep contact data separate from aggregate analytics.

## Instrumentation priorities

First define event names for calculator start, valid calculation and recommendation expansion. Use a short-lived session identifier to deduplicate events where appropriate. Do not collect raw descriptions, email addresses, workload identifiers or token contents in analytics. Review consent and retention requirements before adding production telemetry. The existing application does not provide these aggregate product measurements.

Next track opt-in consultation completion and error categories without including contact details. Compare weekly cohorts and check whether users abandon the form at specific validation steps. Validate event counts against controlled local tests before interpreting a trend.

## Pivot threshold

As a provisional threshold, if fewer than 20% of calculator starts complete after 200 genuine starts over four weeks, investigate the input burden and test a simpler workflow. If completion is healthy but fewer than 5% request a consultation, review the value of the offer with willing users before changing the product direction. These thresholds are hypotheses.

Daily active users are a poor primary measure for a cost-analysis tool. Teams may use it during a pricing change or budget review and then return weeks later. A completed report is closer to the decision the product supports. Track repeat use as a secondary signal once privacy-respecting measurement is available.

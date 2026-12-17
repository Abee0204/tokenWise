import { getModel } from "@/lib/tokenwise/model-catalog";
import type { EngineResult } from "@/lib/tokenwise/engine";
import { STRATEGY_LABELS } from "./format";

export function MethodologySection({ result }: { result: EngineResult }) {
  const modelIds = new Set(result.workloads.flatMap((item) => [
    item.currentModel.id,
    ...(item.recommendedModel ? [item.recommendedModel.id] : []),
    ...item.alternatives.map((alternative) => alternative.modelId),
  ]));
  const sources = Array.from(modelIds)
    .map((id) => getModel(id))
    .filter((model): model is NonNullable<typeof model> => model !== undefined)
    .map((model) => ({ name: `${model.displayName} · ${model.providerId}`, url: model.pricing.pricingSourceUrl }))
    .filter((source, index, all) => all.findIndex((candidate) => candidate.url === source.url) === index);

  return (
    <section className="report-section methodology-section" aria-labelledby="methodology-heading">
      <details>
        <summary id="methodology-heading">How we calculated your savings</summary>
        <div className="methodology-content">
          <div className="methodology-copy">
            <h4>Cost basis</h4>
            <p>Monthly input and output tokens are each estimated from requests multiplied by average tokens per request. Each volume is priced separately per million tokens using the selected model’s catalog rates. The engine keeps full precision through the calculation and rounds only for display.</p>
            <h4>Quality-aware model selection</h4>
            <p>Models are screened by the selected task and quality requirement. The catalog tiers are evidence-informed screening heuristics, not benchmark thresholds or guarantees that outputs will match. Validate recommendations with representative prompts.</p>
            <h4>Cache and batch assumptions</h4>
            <p>Cache estimates apply only to repeated input prefixes that meet the catalog assumptions, with a modeled 50% cache-hit rate. Batch pricing applies only to the entered eligible request share and only where a model-specific rate is verified. The engine avoids cache/batch stacking where provider documentation does not establish that combination.</p>
            <h4>Routing and double counting</h4>
            <p>Routing percentages are assumed task-level shares because the form does not measure request difficulty; both models must pass the selected quality screen. Under that same-threshold rule, a full replacement can dominate a partial route, so a route may not be selected. For each workload the engine compares keep-current, full replacement and routing as alternative strategies, then applies eligible pricing adjustments to the selected traffic segments. Savings are attributed incrementally and reconcile to baseline minus optimized cost.</p>
            <h4>Pricing date</h4>
            <p>Catalog pricing was checked on {result.pricingCheckedOn}. Actual billing can vary by provider tier, context length, region, cache hits, contract and future price changes.</p>
          </div>

          <div className="methodology-ledger">
            <h4>Selected strategies</h4>
            <ul>{result.workloads.map((item) => <li key={item.workload.id}><span>{item.workload.taskType}</span><strong>{STRATEGY_LABELS[item.strategy]}</strong></li>)}</ul>
            <h4>Engine assumptions</h4>
            <ul>{result.assumptions.map((assumption) => <li key={assumption}>{assumption}</li>)}</ul>
            <h4>Official pricing sources</h4>
            <ul className="pricing-source-list">{sources.map((source) => <li key={source.url}><a href={source.url} target="_blank" rel="noreferrer">{source.name} ↗</a></li>)}</ul>
            <p className="methodology-version">{result.pricingVersion} · checked {result.pricingCheckedOn}</p>
          </div>
        </div>
      </details>
    </section>
  );
}

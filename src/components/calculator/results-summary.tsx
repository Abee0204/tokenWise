import type { EngineResult, OptimizationMethod } from "@/lib/tokenwise/engine";

const MONEY = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
const METHOD_LABELS: Record<OptimizationMethod, string> = {
  "model-downgrade": "Model selection",
  "model-routing": "Model routing",
  "prompt-caching": "Prompt caching",
  "batch-processing": "Batch processing",
  "committed-capacity": "Illustrative committed capacity",
};

type Props = { result: EngineResult };

export function ResultsSummary({ result }: Props) {
  return (
    <section className="engine-results" aria-labelledby="results-heading" aria-live="polite">
      <div className="engine-results-head">
        <div>
          <p className="eyebrow"><span className="eyebrow-rule" /> DETERMINISTIC ESTIMATE</p>
          <h2 id="results-heading">Monthly cost analysis</h2>
        </div>
        <p className="engine-version">Pricing checked {result.pricingCheckedOn}</p>
      </div>
      <dl className="engine-totals">
        <div><dt>Current monthly cost</dt><dd>{MONEY.format(result.totals.currentMonthlyCost)}</dd><small>Annual {MONEY.format(result.totals.currentAnnualCost)}</small></div>
        <div><dt>Estimated optimized cost</dt><dd>{MONEY.format(result.totals.optimizedMonthlyCost)}</dd><small>Annual {MONEY.format(result.totals.optimizedAnnualCost)}</small></div>
        <div><dt>Estimated monthly savings</dt><dd>{MONEY.format(result.totals.monthlySavings)}</dd><small>{MONEY.format(result.totals.annualSavings)} per year · {result.totals.savingsPercent.toFixed(1)}%</small></div>
      </dl>
      <div className="engine-breakdown">
        <h3>Attributed savings</h3>
        <ul>
          {(Object.entries(result.breakdown) as [OptimizationMethod, number][]).map(([method, amount]) => (
            <li key={method}><span>{METHOD_LABELS[method]}</span><strong>{MONEY.format(amount)}</strong></li>
          ))}
        </ul>
        <p>Attributions are incremental. Their total reconciles to the difference between current and optimized cost.</p>
      </div>
      <div className="engine-workloads">
        {result.workloads.map((item, index) => (
          <article className="engine-workload" key={item.workload.id}>
            <p className="mono-overline">WORKLOAD {String(index + 1).padStart(2, "0")} · {item.workload.taskType}</p>
            <h3>{item.currentModel.name} <span>→</span> {item.recommendedModel?.name ?? item.currentModel.name}</h3>
            <p>{item.explanation}</p>
            <p className="engine-note">Illustrative commitment alternative ({item.commitmentScenario.discountPercent}%): {MONEY.format(item.commitmentScenario.monthlyCost)} monthly cost and {MONEY.format(item.commitmentScenario.monthlySavings)} modeled reduction. This is separate from the optimized totals and is not a provider offer.</p>
            <dl>
              <div><dt>Current</dt><dd>{MONEY.format(item.currentCost)}</dd></div>
              <div><dt>Optimized</dt><dd>{MONEY.format(item.optimizedCost)}</dd></div>
              <div><dt>Monthly savings</dt><dd>{MONEY.format(item.monthlySavings)}</dd></div>
            </dl>
            <ul className="engine-workload-breakdown">{(Object.entries(item.breakdown) as [OptimizationMethod, number][]).filter(([, amount]) => amount > 0).map(([method, amount]) => <li key={method}><span>{METHOD_LABELS[method]}</span><strong>{MONEY.format(amount)}</strong></li>)}</ul>
            {item.routing && <p className="engine-note">Routing assumption: {item.routing.alternateModelSharePercent}% to the economical model; {item.routing.currentModelSharePercent}% remains on the selected model.</p>}
            {item.tradeOffs.map((tradeOff) => <p className="engine-note" key={tradeOff}>{tradeOff}</p>)}
            {Object.entries(item.unsupportedOptimizations).map(([method, reason]) => <p className="engine-note" key={method}>{method.replaceAll("-", " ")} unavailable: {reason}</p>)}
            {item.alternatives.length > 0 && (
              <details className="engine-alternatives">
                <summary>Other quality-eligible alternatives</summary>
                <ul>{item.alternatives.map((alternative) => <li key={alternative.modelId}>
                  <span>{alternative.modelName} · {alternative.qualityTier}</span>
                  <strong>{MONEY.format(alternative.monthlyCost)}</strong>
                </li>)}</ul>
              </details>
            )}
          </article>
        ))}
      </div>
      <ul className="engine-assumptions">
        {result.assumptions.map((assumption) => <li key={assumption}>{assumption}</li>)}
      </ul>
    </section>
  );
}






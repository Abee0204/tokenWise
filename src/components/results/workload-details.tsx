import { getModel } from "@/lib/tokenwise/model-catalog";
import type { WorkloadResult } from "@/lib/tokenwise/engine";
import { formatCount, formatMoney, formatPercent, formatPrice, formatSignedMoney, METHOD_LABELS, modelName, providerName } from "./format";
import { ModelComparisonTable } from "./model-comparison-table";

const volume = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

export function WorkloadDetails({ result }: { result: WorkloadResult }) {
  const workload = result.workload;
  const current = getModel(result.currentModel.id);
  const selectedId = result.recommendedModel?.id ?? result.currentModel.id;
  const selected = getModel(selectedId);
  const inputTokens = workload.monthlyRequests * workload.averageInputTokens;
  const outputTokens = workload.monthlyRequests * workload.averageOutputTokens;
  const applied = (Object.entries(result.breakdown) as [keyof WorkloadResult["breakdown"], number][])
    .filter(([method, amount]) => method !== "committed-capacity" && amount !== 0);

  return (
    <details className="workload-detail">
      <summary>Open workload detail and alternatives</summary>
      <div className="workload-detail-content">
        <div className="detail-grid">
          <section aria-labelledby={`workload-volume-${workload.id}`}>
            <h5 id={`workload-volume-${workload.id}`}>Monthly volume</h5>
            <dl className="detail-facts">
              <div><dt>Requests</dt><dd>{formatCount(workload.monthlyRequests)}</dd></div>
              <div><dt>Input tokens</dt><dd>{formatCount(inputTokens)}</dd></div>
              <div><dt>Output tokens</dt><dd>{formatCount(outputTokens)}</dd></div>
              <div><dt>Average input / request</dt><dd>{formatCount(workload.averageInputTokens)}</dd></div>
              <div><dt>Average output / request</dt><dd>{formatCount(workload.averageOutputTokens)}</dd></div>
              <div><dt>Task / quality</dt><dd>{workload.taskType} · {workload.qualityRequirement}</dd></div>
            </dl>
          </section>
          <section aria-labelledby={`workload-prices-${workload.id}`}>
            <h5 id={`workload-prices-${workload.id}`}>Published token prices · per 1M</h5>
            <dl className="detail-facts">
              <div><dt>Current · {providerName(result.currentModel.providerId)} / {modelName(current?.id, result.currentModel.name)}</dt><dd>{formatPrice(current?.pricing.inputPricePerMillionTokens)} input · {formatPrice(current?.pricing.outputPricePerMillionTokens)} output</dd></div>
              <div><dt>Selected · {providerName(selected?.providerId ?? result.currentModel.providerId)} / {selected?.displayName ?? result.currentModel.name}</dt><dd>{formatPrice(selected?.pricing.inputPricePerMillionTokens)} input · {formatPrice(selected?.pricing.outputPricePerMillionTokens)} output</dd></div>
            </dl>
            <p className="price-source-line">Sources: {current && <a href={current.pricing.pricingSourceUrl} target="_blank" rel="noreferrer">current model pricing</a>}{current && selected && " · "}{selected && <a href={selected.pricing.pricingSourceUrl} target="_blank" rel="noreferrer">selected model pricing</a>}</p>
          </section>
        </div>

        {result.routing && (
          <section className="routing-allocation" aria-labelledby={`routing-${workload.id}`}>
            <h5 id={`routing-${workload.id}`}>Assumed traffic allocation</h5>
            <p>{result.routing.currentModelSharePercent}% stays on {result.currentModel.name}; {result.routing.alternateModelSharePercent}% routes to {modelName(result.routing.alternateModelId, result.recommendedModel?.name ?? "the selected alternative")}.</p>
          </section>
        )}

        <section className="segment-section" aria-labelledby={`segments-${workload.id}`}>
          <h5 id={`segments-${workload.id}`}>Engine traffic segments</h5>
          <div className="segment-table-wrap">
            <table className="segment-table">
              <thead><tr><th scope="col">Model</th><th scope="col">Execution</th><th scope="col">Requests</th><th scope="col">Input tokens</th><th scope="col">Output tokens</th><th scope="col">Cache</th><th scope="col">Segment cost</th></tr></thead>
              <tbody>{result.segments.map((segment, index) => (
                <tr key={`${segment.modelId}-${segment.execution}-${index}`}>
                  <td data-label="Model">{modelName(segment.modelId, segment.modelId)}</td>
                  <td data-label="Execution">{segment.execution}</td>
                  <td data-label="Requests">{volume.format(segment.requests)}</td>
                  <td data-label="Input tokens">{formatCount(segment.inputTokens)}</td>
                  <td data-label="Output tokens">{formatCount(segment.outputTokens)}</td>
                  <td data-label="Cache">{segment.caching === "estimated" ? "Estimated" : "Not applied"}</td>
                  <td data-label="Segment cost">{formatMoney(segment.cost)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </section>

        <section className="detail-methods" aria-labelledby={`methods-${workload.id}`}>
          <h5 id={`methods-${workload.id}`}>Incremental method attribution</h5>
          {applied.length ? <ul>{applied.map(([method, amount]) => <li key={method}><span>{METHOD_LABELS[method]}</span><strong>{formatSignedMoney(amount)}</strong></li>)}</ul> : <p>No optimization method reduced this workload’s estimated cost.</p>}
          <p>Workload savings: {formatMoney(result.monthlySavings)} per month · {formatMoney(result.annualSavings)} per year · {formatPercent(result.savingsPercent)} reduction</p>
        </section>

        {result.tradeOffs.length > 0 && <section className="detail-limitations"><h5>Assumptions and trade-offs</h5><ul>{result.tradeOffs.map((tradeOff) => <li key={tradeOff}>{tradeOff}</li>)}</ul></section>}
        {Object.keys(result.unsupportedOptimizations).length > 0 && (
          <section className="detail-limitations"><h5>Optimizations not applied</h5><ul>
            {Object.entries(result.unsupportedOptimizations).map(([method, reason]) => <li key={method}><strong>{METHOD_LABELS[method as keyof typeof METHOD_LABELS] ?? method.replaceAll("-", " ")}:</strong> {reason}</li>)}
          </ul></section>
        )}

        <section className="alternative-section" aria-labelledby={`alternatives-${workload.id}`}>
          <h5 id={`alternatives-${workload.id}`}>Eligible model alternatives</h5>
          <ModelComparisonTable alternatives={result.alternatives} selectedModelId={result.strategy === "keep-current" ? null : result.recommendedModel?.id ?? null} />
        </section>
      </div>
    </details>
  );
}

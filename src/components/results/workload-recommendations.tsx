import type { EngineResult } from "@/lib/tokenwise/engine";
import { formatMoney, formatPercent, providerName, STRATEGY_LABELS } from "./format";
import { WorkloadDetails } from "./workload-details";

export function WorkloadRecommendations({ result }: { result: EngineResult }) {
  return (
    <section className="report-section recommendations-section" aria-labelledby="recommendations-heading">
      <div className="report-section-heading">
        <p className="report-kicker">04 / WORKLOAD REVIEW</p>
        <h3 id="recommendations-heading">One decision at a time</h3>
      </div>
      <div className="recommendation-table-wrap">
        <table className="recommendation-table">
          <thead><tr><th scope="col">Workload</th><th scope="col">Current model</th><th scope="col">Selected strategy / model</th><th scope="col">Current / optimized monthly</th><th scope="col">Monthly / annual savings</th><th scope="col">Reduction</th></tr></thead>
          <tbody>{result.workloads.map((item, index) => {
            const selectedProvider = item.recommendedModel?.providerId ?? item.currentModel.providerId;
            const selectedName = item.recommendedModel?.name ?? item.currentModel.name;
            return (
              <tr key={item.workload.id}>
                <td data-label="Workload"><span className="workload-index">{String(index + 1).padStart(2, "0")}</span><strong>{item.workload.taskType}</strong><span>{item.workload.qualityRequirement}</span></td>
                <td data-label="Current model"><span>{providerName(item.currentModel.providerId)}</span><strong>{item.currentModel.name}</strong></td>
                <td data-label="Selected strategy / model"><span>{STRATEGY_LABELS[item.strategy]}</span><strong>{providerName(selectedProvider)} · {selectedName}</strong>{item.routing && <small>{item.routing.currentModelSharePercent}% current / {item.routing.alternateModelSharePercent}% routed</small>}</td>
                <td data-label="Current / optimized monthly"><span>{formatMoney(item.currentCost)}</span><strong>{formatMoney(item.optimizedCost)}</strong></td>
                <td data-label="Monthly / annual savings"><strong className={item.monthlySavings > 0 ? "positive-number" : ""}>{formatMoney(item.monthlySavings)}</strong><span>{formatMoney(item.annualSavings)} / year</span></td>
                <td data-label="Reduction">{formatPercent(item.savingsPercent)}</td>
              </tr>
            );
          })}</tbody>
        </table>
      </div>

      <div className="workload-explanations">
        {result.workloads.map((item, index) => (
          <article className="workload-explanation" key={item.workload.id}>
            <div><span className="report-kicker">WORKLOAD {String(index + 1).padStart(2, "0")}</span><p>{item.explanation}</p></div>
            <WorkloadDetails result={item} />
          </article>
        ))}
      </div>
    </section>
  );
}

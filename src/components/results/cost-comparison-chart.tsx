import type { EngineResult } from "@/lib/tokenwise/engine";
import { formatMoney } from "./format";

export function CostComparisonChart({ result, standalone = false }: {
  result: { totals: Pick<EngineResult["totals"], "currentMonthlyCost" | "optimizedMonthlyCost"> };
  standalone?: boolean;
}) {
  const Heading = standalone ? "h2" : "h3";
  const current = result.totals.currentMonthlyCost;
  const optimized = result.totals.optimizedMonthlyCost;
  const scale = Math.max(current, optimized);
  const currentWidth = scale > 0 ? Math.min(100, Math.max(0, current / scale * 100)) : 0;
  const optimizedWidth = scale > 0 ? Math.min(100, Math.max(0, optimized / scale * 100)) : 0;

  return (
    <section className="report-section comparison-section" aria-labelledby="comparison-heading">
      <div className="report-section-heading">
        <p className="report-kicker">02 / COST COMPARISON</p>
        <Heading id="comparison-heading">Spend, on one scale</Heading>
      </div>
      <figure className="cost-chart" role="img" aria-label={`Monthly cost comparison. Current ${formatMoney(current)}; optimized ${formatMoney(optimized)}. Both bars use a zero-based scale.`}>
        <figcaption>MONTHLY TOKEN COST · USD · ZERO-BASED SCALE</figcaption>
        <div className="cost-chart-row">
          <span className="cost-chart-label">Current</span>
          <span className="cost-chart-track"><i className="cost-chart-current" style={{ width: `${currentWidth}%` }} /></span>
          <strong>{formatMoney(current)}</strong>
        </div>
        <div className="cost-chart-row">
          <span className="cost-chart-label">Optimized</span>
          <span className="cost-chart-track"><i className="cost-chart-optimized" style={{ width: `${optimizedWidth}%` }} /></span>
          <strong>{formatMoney(optimized)}</strong>
        </div>
        {scale === 0 && <p className="chart-zero-note">Both estimates are zero; there is no positive bar to display.</p>}
        <p className="cost-chart-note">Both bars share the same zero origin and full-cost scale. Savings are not magnified by cropping the axis.</p>
      </figure>
    </section>
  );
}

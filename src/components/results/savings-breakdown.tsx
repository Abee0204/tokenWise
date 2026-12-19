import type { EngineResult, OptimizationMethod } from "@/lib/tokenwise/engine";
import { formatPercent, formatSignedMoney, METHOD_LABELS } from "./format";

const DISPLAY_METHODS: OptimizationMethod[] = [
  "model-downgrade",
  "prompt-caching",
  "batch-processing",
  "model-routing",
];

export function SavingsBreakdown({ result, standalone = false }: {
  result: { totals: Pick<EngineResult["totals"], "monthlySavings">; breakdown: EngineResult["breakdown"] };
  standalone?: boolean;
}) {
  const Heading = standalone ? "h2" : "h3";
  const largest = Math.max(0, ...DISPLAY_METHODS.map((method) => Math.abs(result.breakdown[method])));
  const hasSavings = result.totals.monthlySavings > 0;

  return (
    <section className="report-section breakdown-section" aria-labelledby="breakdown-heading">
      <div className="report-section-heading">
        <p className="report-kicker">03 / INCREMENTAL ATTRIBUTION</p>
        <Heading id="breakdown-heading">Where the estimate changes</Heading>
      </div>
      <p className="report-intro-note">Each figure is the engine’s net contribution after the prior step. A negative model-selection amount is a cost increase offset by later pricing reductions.</p>
      <div className="contribution-list">
        {DISPLAY_METHODS.map((method) => {
          const amount = result.breakdown[method];
          const isNegative = amount < 0;
          const width = largest > 0 ? Math.min(100, Math.abs(amount) / largest * 100) : 0;
          const share = hasSavings ? amount / result.totals.monthlySavings * 100 : null;
          return (
            <div className="contribution-row" key={method}>
              <span className="contribution-name">{METHOD_LABELS[method]}</span>
              <span className="contribution-bar" aria-hidden="true">
                <span className="contribution-negative">{isNegative && <i style={{ width: `${width}%` }} />}</span>
                <span className="contribution-zero" />
                <span className="contribution-positive">{!isNegative && amount !== 0 && <i style={{ width: `${width}%` }} />}</span>
              </span>
              <strong className={isNegative ? "contribution-cost" : amount > 0 ? "contribution-saving" : ""}>{formatSignedMoney(amount)}</strong>
              <span className="contribution-share">{share === null ? "—" : formatPercent(share)}</span>
            </div>
          );
        })}
      </div>
      <div className="contribution-total"><span>Net monthly savings · reconciles to optimized result</span><strong>{formatSignedMoney(result.totals.monthlySavings)}</strong></div>
      {!standalone && <p className="report-footnote">The illustrative committed-capacity scenario is shown separately and is not included in this breakdown.</p>}
    </section>
  );
}

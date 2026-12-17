import type { EngineResult } from "@/lib/tokenwise/engine";
import { formatMoney, formatPercent } from "./format";

export function FinancialOverview({ result }: { result: EngineResult }) {
  const { totals } = result;
  const hasSavings = totals.monthlySavings > 0;

  return (
    <section className="report-section financial-overview" aria-labelledby="financial-heading">
      <div className="report-section-heading">
        <p className="report-kicker">01 / FINANCIAL OVERVIEW</p>
        <h3 id="financial-heading">The monthly picture</h3>
      </div>
      <dl className="financial-primary">
        <div>
          <dt>Current monthly cost</dt>
          <dd>{formatMoney(totals.currentMonthlyCost)}</dd>
          <span>Current workload profile</span>
        </div>
        <div>
          <dt>Optimized monthly cost</dt>
          <dd>{formatMoney(totals.optimizedMonthlyCost)}</dd>
          <span>Selected engine strategy</span>
        </div>
        <div className={hasSavings ? "financial-positive" : "financial-neutral"}>
          <dt>Annual potential savings</dt>
          <dd>{formatMoney(totals.annualSavings)}</dd>
          <span>{hasSavings ? "Estimated from monthly results" : "No positive savings estimated"}</span>
        </div>
      </dl>
      <dl className="financial-secondary">
        <div><dt>Monthly potential savings</dt><dd>{formatMoney(totals.monthlySavings)}</dd></div>
        <div><dt>Cost reduction</dt><dd>{formatPercent(totals.savingsPercent)}</dd></div>
        <div><dt>Current annual cost</dt><dd>{formatMoney(totals.currentAnnualCost)}</dd></div>
        <div><dt>Optimized annual cost</dt><dd>{formatMoney(totals.optimizedAnnualCost)}</dd></div>
      </dl>
    </section>
  );
}

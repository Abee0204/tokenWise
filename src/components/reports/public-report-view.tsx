import Link from "next/link";
import type { PublicReport } from "@/lib/tokenwise/reports/snapshot";
import { CostComparisonChart } from "@/components/results/cost-comparison-chart";
import { SavingsBreakdown } from "@/components/results/savings-breakdown";
import { formatCount, formatMoney, formatPercent, STRATEGY_LABELS } from "@/components/results/format";
import { ReportActions } from "./report-actions";

const tierNotes = {
  frontier: "Highest quality screening tier",
  capable: "Balanced quality screening tier",
  economical: "Cost-focused quality screening tier",
  unrated: "Quality tier unavailable",
};
const tokenPrice = new Intl.NumberFormat("en-US", {
  style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 6,
});

export function PublicReportView({ report }: { report: PublicReport }) {
  const { snapshot, createdAt } = report;
  const { totals } = snapshot;
  const figures = [
    ["Current monthly cost", formatMoney(totals.currentMonthlyCost)],
    ["Optimized monthly cost", formatMoney(totals.optimizedMonthlyCost)],
    ["Monthly savings", formatMoney(totals.monthlySavings)],
    ["Annual savings", formatMoney(totals.annualSavings)],
    ["Cost reduction", formatPercent(totals.savingsPercent)],
  ];
  return (
    <main className="shared-report-page">
      <div className="shared-masthead">
        <Link className="brand" href="/" prefetch={false}>TokenWise</Link>
        <span className="report-kicker">SHARED COST STUDY</span>
      </div>
      <header className="shared-report-header">
        <p className="report-kicker">AI SPENDING / FINANCIAL ANALYSIS</p>
        <h1>AI cost analysis.</h1>
        <p>Published <time dateTime={createdAt}>{createdAt.slice(0, 10)} (UTC)</time> · Pricing checked {snapshot.pricingCheckedOn}</p>
        <p className="report-disclaimer">Anyone with this link can view this snapshot. Estimates use the catalog saved at publication.</p>
        <ReportActions />
      </header>
      <section className="report-section" aria-labelledby="shared-overview">
        <div className="report-section-heading">
          <p className="report-kicker">01 / FINANCIAL OVERVIEW</p>
          <h2 id="shared-overview">The monthly picture</h2>
        </div>
        <dl className="shared-figures">
          {figures.map(([label, value], index) => <div key={label} className={index >= 2 ? "shared-saving" : undefined}>
            <dt>{label}</dt><dd>{value}</dd>
          </div>)}
        </dl>
      </section>
      <CostComparisonChart result={snapshot} standalone />
      <SavingsBreakdown result={snapshot} standalone />
      <section className="report-section" aria-labelledby="shared-workloads">
        <div className="report-section-heading">
          <p className="report-kicker">04 / WORKLOAD REVIEW</p>
          <h2 id="shared-workloads">Recommendations</h2>
        </div>
        {snapshot.workloads.map((w, index) => (
          <article className="shared-workload" key={index}>
            <p className="report-kicker">WORKLOAD {String(index + 1).padStart(2, "0")}</p>
            <h3>{w.input.taskType}</h3>
            <div className="shared-workload-grid">
              <dl className="shared-facts">
                <div><dt>Current model</dt><dd>{w.currentModel.name}</dd></div>
                <div><dt>Selected model</dt><dd>{w.recommendedModel?.name ?? w.currentModel.name}</dd></div>
                <div><dt>Strategy</dt><dd>{STRATEGY_LABELS[w.strategy]}</dd></div>
                <div><dt>Quality requirement</dt><dd>{w.input.qualityRequirement}</dd></div>
              </dl>
              <dl className="shared-facts">
                <div><dt>Monthly requests</dt><dd>{formatCount(w.input.monthlyRequests)}</dd></div>
                <div><dt>Tokens per request</dt><dd>{formatCount(w.input.averageInputTokens)} input / {formatCount(w.input.averageOutputTokens)} output</dd></div>
                <div><dt>Monthly cost</dt><dd>{formatMoney(w.currentCost)} → {formatMoney(w.optimizedCost)}</dd></div>
                <div><dt>Monthly savings</dt><dd>{formatMoney(w.monthlySavings)}</dd></div>
              </dl>
            </div>
            <p>Repeated prefix {formatPercent(w.input.repeatedPrefixPercent, 0)} · Batch eligible {formatPercent(w.input.batchEligiblePercent, 0)}</p>
            {w.routing && <p>Assumed routing: {w.routing.currentModelSharePercent}% current / {w.routing.alternateModelSharePercent}% alternate.</p>}
            {w.alternatives.length > 0 ? <section className="shared-alternatives" aria-label={`Workload ${index + 1} alternatives`}>
              <h4>Eligible alternatives</h4>
              <ul>{w.alternatives.map((a) => <li key={a.modelId}>
                <strong>{a.modelName}</strong>
                <span>{tierNotes[a.qualityTier]} · {a.qualityTier}</span>
                <span className="shared-price">{tokenPrice.format(a.inputPricePerMillion)} input / {tokenPrice.format(a.outputPricePerMillion)} output per 1M tokens</span>
                <span className="shared-price">{formatMoney(a.monthlyCost)} estimated monthly · {formatMoney(a.potentialMonthlySavings)} potential savings</span>
              </li>)}</ul>
              <p>Lower token prices can come with different quality and capability limits. These tiers are screening heuristics; test representative prompts before switching.</p>
            </section> : <p>No eligible alternatives were recorded for this workload.</p>}
          </article>
        ))}
      </section>
      <section className="report-section shared-methodology" aria-labelledby="shared-assumptions">
        <div className="report-section-heading">
          <p className="report-kicker">05 / METHODOLOGY</p>
          <h2 id="shared-assumptions">Assumptions and limitations</h2>
        </div>
        <p>Monthly estimates use the saved request volumes, token averages and catalog rates. Actual bills and model quality may differ.</p>
        <ul>{[...snapshot.assumptions, ...snapshot.warnings].map((text, index) => <li key={index}>{text}</li>)}</ul>
        <p className="shared-price">Catalog {snapshot.pricingVersion} · checked {snapshot.pricingCheckedOn}</p>
      </section>
      <footer className="shared-footer">
        <div><p className="report-kicker">TOKENWISE</p><h2>Explore your own costs.</h2></div>
        <Link className="button button-olive" href="/calculator" prefetch={false}>Calculate a new report <span aria-hidden="true">↗</span></Link>
      </footer>
    </main>
  );
}

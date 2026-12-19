import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { getPublicReport } from "@/lib/tokenwise/reports/service";
import { formatMoney, formatPercent, formatSignedMoney, METHOD_LABELS, STRATEGY_LABELS } from "@/components/results/format";
import type { OptimizationMethod } from "@/lib/tokenwise/engine";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Shared cost analysis | TokenWise",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function SharedReportPage({ params }: { params: Promise<{ id: string }> }) {
  const report = await getPublicReport((await params).id);
  if (!report) notFound();
  const { snapshot } = report;
  const totals = snapshot.totals;
  return (
    <main className="shared-report-page">
      <Link className="calculator-back" href="/" prefetch={false}>← TokenWise home</Link>
      <header className="report-header">
        <p className="report-kicker">TOKENWISE / SHARED COST STUDY</p>
        <h1>AI cost analysis.</h1>
        <p>Published {report.createdAt.slice(0, 10)} · Prices checked {snapshot.pricingCheckedOn}</p>
        <p className="report-disclaimer">Anyone with this link can view this snapshot. Figures are estimates using the pricing catalog at publication.</p>
      </header>
      <section className="report-section">
        <h2>Financial overview</h2>
        <dl className="shared-figures">
          {[
            ["Current monthly cost", formatMoney(totals.currentMonthlyCost)],
            ["Optimized monthly cost", formatMoney(totals.optimizedMonthlyCost)],
            ["Monthly savings", formatMoney(totals.monthlySavings)],
            ["Annual savings", formatMoney(totals.annualSavings)],
            ["Reduction", formatPercent(totals.savingsPercent)],
          ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>
      </section>
      <section className="report-section">
        <h2>Savings breakdown</h2>
        <dl className="shared-figures">
          {(Object.entries(snapshot.breakdown) as [OptimizationMethod, number][])
            .filter(([method]) => method !== "committed-capacity")
            .map(([method, value]) => <div key={method}><dt>{METHOD_LABELS[method]}</dt><dd>{formatSignedMoney(value)}</dd></div>)}
        </dl>
      </section>
      <section className="report-section">
        <h2>Workload recommendations</h2>
        {snapshot.workloads.map((w, index) => (
          <article className="shared-workload" key={index}>
            <h3>Workload {index + 1} · {w.input.taskType}</h3>
            <p>{w.currentModel.name} → {w.recommendedModel?.name ?? w.currentModel.name}</p>
            <p>{STRATEGY_LABELS[w.strategy]} · {w.input.qualityRequirement}</p>
            <p>{w.input.monthlyRequests.toLocaleString("en-US")} monthly requests · {w.input.averageInputTokens} input tokens · {w.input.averageOutputTokens} output tokens</p>
            <p>Repeated prefix {w.input.repeatedPrefixPercent}% · Batch eligible {w.input.batchEligiblePercent}%</p>
            <p>{formatMoney(w.currentCost)} current · {formatMoney(w.optimizedCost)} optimized · {formatMoney(w.monthlySavings)} monthly savings</p>
            {w.routing && <p>Routing: {w.routing.alternateModelSharePercent}% to the alternate model.</p>}
            {w.alternatives.length > 0 && <details><summary>Alternative models</summary>
              <ul>{w.alternatives.map((a) => <li key={a.modelId}>
                {a.modelName} · {a.qualityTier} · {formatMoney(a.inputPricePerMillion)} input / {formatMoney(a.outputPricePerMillion)} output per million tokens
                {" · "}{formatMoney(a.monthlyCost)} monthly
              </li>)}</ul>
            </details>}
          </article>
        ))}
      </section>
      <section className="report-section">
        <h2>Assumptions and limitations</h2>
        <ul>{[...snapshot.assumptions, ...snapshot.warnings].map((text, i) => <li key={i}>{text}</li>)}</ul>
        <p>Catalog version {snapshot.pricingVersion}. Actual provider bills and quality outcomes may differ.</p>
      </section>
    </main>
  );
}

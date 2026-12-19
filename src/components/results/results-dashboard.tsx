import type { EngineResult } from "@/lib/tokenwise/engine";
import { CommitmentScenario } from "./commitment-scenario";
import { CostComparisonChart } from "./cost-comparison-chart";
import { FinancialOverview } from "./financial-overview";
import { MethodologySection } from "./methodology-section";
import { ReportCTA } from "./report-cta";
import { ReportHeader } from "./report-header";
import { SavingsBreakdown } from "./savings-breakdown";
import { WorkloadRecommendations } from "./workload-recommendations";
import { ShareReport } from "./share-report";

type Props = {
  result: EngineResult;
  stale: boolean;
  onEdit: () => void;
  onRecalculate: () => void;
};

export function ResultsDashboard({ result, stale, onEdit, onRecalculate }: Props) {
  return (
    <section className="results-dashboard" aria-labelledby="results-heading" aria-live="polite">
      {stale && (
        <div className="results-stale-notice" role="status">
          <p>These results use an earlier version of your workload inputs. Recalculate to refresh the estimate.</p>
          <button type="button" onClick={onRecalculate}>Recalculate savings</button>
        </div>
      )}
      <ReportHeader result={result} onEdit={onEdit} />
      {!stale && <ShareReport key={JSON.stringify(result.workloads.map((w) => w.workload))} workloads={result.workloads.map((w) => w.workload)} />}
      <FinancialOverview result={result} />
      {result.totals.monthlySavings > 1_000 && <ReportCTA result={result} stale={stale} />}
      <CostComparisonChart result={result} />
      <SavingsBreakdown result={result} />
      <WorkloadRecommendations result={result} />
      <CommitmentScenario result={result} />
      <section className="report-section report-warnings" aria-labelledby="warnings-heading">
        <div className="report-section-heading">
          <p className="report-kicker">06 / LIMITATIONS</p>
          <h3 id="warnings-heading">Quality and pricing warnings</h3>
        </div>
        <ul>{result.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>
        <p>Published rates can change. Confirm regional, context and contract pricing and evaluate model outputs before changing production traffic.</p>
      </section>
      <MethodologySection result={result} />
      {result.totals.monthlySavings <= 1_000 && <ReportCTA result={result} stale={stale} />}
    </section>
  );
}

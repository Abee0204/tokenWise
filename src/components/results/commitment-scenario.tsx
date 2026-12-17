import type { EngineResult } from "@/lib/tokenwise/engine";
import { formatMoney } from "./format";

export function CommitmentScenario({ result }: { result: EngineResult }) {
  const monthlyCost = result.workloads.reduce((total, item) => total + item.commitmentScenario.monthlyCost, 0);
  const monthlySavings = result.workloads.reduce((total, item) => total + item.commitmentScenario.monthlySavings, 0);
  const discount = result.workloads[0]?.commitmentScenario.discountPercent ?? 20;

  return (
    <section className="report-section commitment-section" aria-labelledby="commitment-heading">
      <div className="report-section-heading">
        <p className="report-kicker">05 / SEPARATE HYPOTHETICAL</p>
        <h3 id="commitment-heading">What if you committed to capacity?</h3>
      </div>
      <p className="report-intro-note">This illustrative {discount}% list-price scenario is not a provider quote and is excluded from the optimized cost and primary savings total.</p>
      <dl className="commitment-metrics">
        <div><dt>Illustrative monthly cost</dt><dd>{formatMoney(monthlyCost)}</dd></div>
        <div><dt>Separate modeled reduction</dt><dd>{formatMoney(monthlySavings)}</dd></div>
      </dl>
      <p className="commitment-risk">Real capacity agreements can include minimum spending, term and usage commitments. Unused capacity can erase the modeled discount; no provider eligibility or contract terms are confirmed here.</p>
    </section>
  );
}

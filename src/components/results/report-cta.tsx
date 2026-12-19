import { useEffect, useRef } from "react";
import type { EngineResult } from "@/lib/tokenwise/engine";
import { formatMoney } from "./format";
import { leadIntentForSavings } from "@/lib/tokenwise/leads/schema";
import { LeadForm } from "./lead-form";

export function ReportCTA({ result, stale }: { result: EngineResult; stale: boolean }) {
  const closedDetails = useRef<HTMLDetailsElement[]>([]);
  useEffect(() => {
    const prepare = () => {
      closedDetails.current = [...document.querySelectorAll<HTMLDetailsElement>(".results-dashboard details:not([open])")];
      closedDetails.current.forEach((detail) => { detail.open = true; });
    };
    const restore = () => {
      closedDetails.current.forEach((detail) => { detail.open = false; });
      closedDetails.current = [];
    };
    window.addEventListener("beforeprint", prepare);
    window.addEventListener("afterprint", restore);
    return () => {
      window.removeEventListener("beforeprint", prepare);
      window.removeEventListener("afterprint", restore);
      restore();
    };
  }, []);
  const savings = result.totals.monthlySavings;
  const intent = leadIntentForSavings(savings);
  const workloads = result.workloads.map((item) => item.workload);

  return (
    <section className={`report-cta${savings > 1_000 ? " report-cta-priority" : ""}`} aria-labelledby="report-cta-heading">
      {intent === "consultation" ? (
        <>
          <p className="report-kicker">A CLOSER LOOK</p>
          <h3 id="report-cta-heading">Discuss your estimate with Meterline.</h3>
          <p>The engine estimates {formatMoney(savings)} in monthly potential savings. Share your details to register consultation interest.</p>
        </>
      ) : intent === "price-drop" ? (
        <>
          <p className="report-kicker">A MODEST OPPORTUNITY</p>
          <h3 id="report-cta-heading">Your current profile has limited modeled savings.</h3>
          <p>There is limited room for further savings under the selected assumptions. Register interest in future price-drop notifications. Automated monitoring is not available yet.</p>
        </>
      ) : (
        <>
          <p className="report-kicker">KEEP THE ANALYSIS</p>
          <h3 id="report-cta-heading">Request an emailed optimization report.</h3>
          <p>Save your analysis privately for a future report email. Email delivery is not available yet. You can also print a copy now.</p>
        </>
      )}
      {stale ? <p>Recalculate before submitting a request for the updated analysis.</p> :
        <LeadForm key={JSON.stringify(workloads)} intent={intent} workloads={workloads} />}
      <button type="button" className="report-print-button" onClick={() => window.print()}>Print / save report</button>
    </section>
  );
}

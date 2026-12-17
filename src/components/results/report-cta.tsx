import { useEffect, useRef } from "react";
import type { EngineResult } from "@/lib/tokenwise/engine";
import { formatMoney } from "./format";

export function ReportCTA({ result }: { result: EngineResult }) {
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
  const alreadyEfficient = savings === 0 && result.workloads.every((item) => item.strategy === "keep-current");

  return (
    <section className={`report-cta${savings > 1_000 ? " report-cta-priority" : ""}`} aria-labelledby="report-cta-heading">
      {savings > 1_000 ? (
        <>
          <p className="report-kicker">A CLOSER LOOK</p>
          <h3 id="report-cta-heading">Discuss your estimate with Meterline.</h3>
          <p>The engine estimates {formatMoney(savings)} in monthly potential savings. Meterline consultation booking is not connected in this build.</p>
          <button type="button" className="unavailable-action" disabled aria-describedby="meterline-unavailable">Meterline consultation · unavailable</button>
          <span id="meterline-unavailable" className="unavailable-note">No booking link or consultation has been created.</span>
        </>
      ) : savings < 50 || alreadyEfficient ? (
        <>
          <p className="report-kicker">A MODEST OPPORTUNITY</p>
          <h3 id="report-cta-heading">Your current profile has limited modeled savings.</h3>
          <p>There is limited room for further savings under the selected assumptions. You can look out for price-drop notifications when this feature becomes available.</p>
          <button type="button" className="unavailable-action" disabled aria-describedby="price-alert-unavailable">Price-drop notifications · unavailable</button>
          <span id="price-alert-unavailable" className="unavailable-note">No email is collected and no notification will be sent.</span>
        </>
      ) : (
        <>
          <p className="report-kicker">KEEP THE ANALYSIS</p>
          <h3 id="report-cta-heading">Save a copy for your next review.</h3>
          <p>Use your browser’s print dialog to print or save this report as a PDF. The report is not stored on a TokenWise server.</p>
        </>
      )}
      <button type="button" className="report-print-button" onClick={() => window.print()}>Print / save report</button>
    </section>
  );
}

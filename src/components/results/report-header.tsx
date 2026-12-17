import type { EngineResult } from "@/lib/tokenwise/engine";

type Props = { result: EngineResult; onEdit: () => void };

export function ReportHeader({ result, onEdit }: Props) {
  return (
    <header className="report-header">
      <div>
        <p className="report-eyebrow"><span /> COST STUDY / DETERMINISTIC ESTIMATE</p>
        <h2 id="results-heading" tabIndex={-1}>Your AI cost analysis.</h2>
        <p className="report-deck">
          An estimate based on {result.workloads.length} workload{result.workloads.length === 1 ? "" : "s"},
          published model pricing and the assumptions listed in this report.
        </p>
      </div>
      <div className="report-meta">
        <dl>
          <div><dt>WORKLOADS</dt><dd>{String(result.workloads.length).padStart(2, "0")}</dd></div>
          <div><dt>PRICES CHECKED</dt><dd>{result.pricingCheckedOn}</dd></div>
        </dl>
        <button type="button" className="report-edit-button" onClick={onEdit}>Edit workload <span aria-hidden="true">↗</span></button>
      </div>
      <p className="report-disclaimer">Estimates only. Provider billing, request-level context lengths, quality outcomes and contract terms can differ.</p>
    </header>
  );
}

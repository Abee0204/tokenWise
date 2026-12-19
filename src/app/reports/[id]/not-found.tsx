import Link from "next/link";

export default function ReportNotFound() {
  return (
    <main className="shared-report-page shared-message">
      <p className="report-kicker">TOKENWISE / SHARED COST STUDY</p>
      <h1>Report unavailable.</h1>
      <p>This link is invalid, the report does not exist, or its snapshot version is unsupported.</p>
      <Link className="report-edit-button" href="/calculator">Calculate a new report</Link>
    </main>
  );
}

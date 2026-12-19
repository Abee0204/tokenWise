"use client";

import Link from "next/link";

export default function ReportError({ retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <main className="shared-report-page shared-message">
      <p className="report-kicker">TOKENWISE / SHARED COST STUDY</p>
      <h1>Report temporarily unavailable.</h1>
      <p>We could not load the saved snapshot. Please try again.</p>
      <button type="button" className="report-edit-button" onClick={retry}>Try again</button>
      <Link className="report-edit-button" href="/calculator">Open calculator</Link>
    </main>
  );
}

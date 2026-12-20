import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { PublicReportView } from "@/components/reports/public-report-view";
import { canonicalAppOrigin, makePublicReportMetadata, publicReportMetadata } from "@/lib/tokenwise/reports/metadata";
import { readPublicReport } from "@/lib/tokenwise/reports/cached-report";

export const dynamic = "force-dynamic";
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  try {
    const report = await readPublicReport((await params).id);
    if (!report) return publicReportMetadata;
    return makePublicReportMetadata(report, canonicalAppOrigin(process.env.TOKENWISE_PUBLIC_URL, process.env.NODE_ENV === "development"));
  } catch {
    // Keep outages out of preview metadata and allow the page error boundary to handle the failure.
    return publicReportMetadata;
  }
}

export default async function SharedReportPage({ params }: { params: Promise<{ id: string }> }) {
  const report = await readPublicReport((await params).id);
  if (!report) notFound();
  return <PublicReportView report={report} />;
}

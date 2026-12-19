import { notFound } from "next/navigation";
import { PublicReportView } from "@/components/reports/public-report-view";
import { publicReportMetadata } from "@/lib/tokenwise/reports/metadata";
import { getPublicReport } from "@/lib/tokenwise/reports/service";

export const dynamic = "force-dynamic";
export const metadata = publicReportMetadata;

export default async function SharedReportPage({ params }: { params: Promise<{ id: string }> }) {
  const report = await getPublicReport((await params).id);
  if (!report) notFound();
  return <PublicReportView report={report} />;
}

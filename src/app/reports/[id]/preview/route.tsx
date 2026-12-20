import { ImageResponse } from "next/og";
import { ReportPreview } from "@/components/reports/report-preview";
import { readPublicReport } from "@/lib/tokenwise/reports/cached-report";
import { previewFonts } from "@/lib/tokenwise/reports/preview-fonts";
import { PREVIEW_HEIGHT, PREVIEW_WIDTH } from "@/lib/tokenwise/reports/preview-format";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const report = await readPublicReport((await params).id);
    if (!report) return new Response("Report not found.", { status: 404, headers: { "Cache-Control": "no-store" } });
    const image = new ImageResponse(<ReportPreview report={report} />, {
      width: PREVIEW_WIDTH, height: PREVIEW_HEIGHT, fonts: await previewFonts(),
    });
    // Buffer before returning so rendering errors never become cacheable successes.
    const bytes = await image.arrayBuffer();
    return new Response(bytes, { headers: {
      "Content-Type": "image/png", "Cache-Control": "public, max-age=3600, s-maxage=86400",
      "X-Content-Type-Options": "nosniff",
    } });
  } catch {
    return new Response("Report preview temporarily unavailable.", {
      status: 503, headers: { "Cache-Control": "no-store" },
    });
  }
}

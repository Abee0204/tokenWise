import type { Metadata } from "next";
import { z } from "zod";
import type { PublicReport } from "./snapshot";
import { formatPreviewMoney, formatPreviewPercent, PREVIEW_ALT, PREVIEW_HEIGHT, PREVIEW_WIDTH } from "./preview-format";

export const publicReportMetadata: Metadata = {
  title: { absolute: "Shared AI cost analysis | TokenWise" },
  description: "An unlisted TokenWise cost analysis with estimated savings, workload recommendations and pricing assumptions.",
  robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
  referrer: "no-referrer",
  openGraph: {
    type: "website",
    title: "Shared AI cost analysis | TokenWise",
    description: "A shareable snapshot of an AI cost analysis.",
  },
  twitter: {
    card: "summary",
    title: "Shared AI cost analysis | TokenWise",
    description: "A shareable snapshot of an AI cost analysis.",
  },
};

// Only an explicitly configured origin can produce absolute social URLs.
export function canonicalAppOrigin(value: string | undefined, development = false): string | null {
  if (!value?.trim()) return null;
  try {
    const url = new URL(value.trim());
    const loopback = url.hostname === "localhost" || url.hostname.endsWith(".localhost") ||
      url.hostname.startsWith("127.") || ["[::1]", "0.0.0.0"].includes(url.hostname);
    if (loopback && !development) return null;
    if ((url.protocol !== "https:" && !(development && loopback && url.protocol === "http:")) ||
      url.username || url.password || url.pathname !== "/" || url.search || url.hash) return null;
    return url.origin;
  } catch { return null; }
}

export function publicReportUrl(id: string, origin: string | null): string | null {
  const trusted = canonicalAppOrigin(origin ?? undefined, process.env.NODE_ENV === "development");
  return trusted && trusted === origin && z.uuid().safeParse(id).success ? `${trusted}/reports/${id}` : null;
}

export function reportPreviewUrl(id: string, origin: string | null): string | null {
  if (!origin || !z.uuid().safeParse(id).success) return null;
  return `${origin}/reports/${id}/preview`;
}

export function makePublicReportMetadata(report: PublicReport, origin: string | null): Metadata {
  const { annualSavings, savingsPercent } = report.snapshot.totals;
  const title = "Shared AI cost analysis | TokenWise";
  const description = annualSavings === 0
    ? "This TokenWise snapshot estimates no annual savings under the selected assumptions."
    : `Estimated ${formatPreviewMoney(annualSavings)} annual savings and ${formatPreviewPercent(savingsPercent)} cost reduction in this TokenWise snapshot.`;
  const image = reportPreviewUrl(report.id, origin);
  return {
    ...publicReportMetadata, title: { absolute: title }, description,
    ...(image && origin ? { alternates: { canonical: `${origin}/reports/${report.id}` } } : {}),
    openGraph: {
      type: "website", title, description,
      ...(image && origin ? { url: `${origin}/reports/${report.id}`,
        images: [{ url: image, width: PREVIEW_WIDTH, height: PREVIEW_HEIGHT, alt: PREVIEW_ALT }] } : {}),
    },
    twitter: { card: image ? "summary_large_image" : "summary", title, description,
      ...(image ? { images: [{ url: image, alt: PREVIEW_ALT }] } : {}) },
  };
}

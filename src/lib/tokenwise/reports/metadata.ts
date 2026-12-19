import type { Metadata } from "next";

// Social metadata is deliberately generic. Future image metadata must use the same public allowlist.
export const publicReportMetadata: Metadata = {
  title: "Shared AI cost analysis | TokenWise",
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

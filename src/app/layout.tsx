import type { Metadata } from "next";
import { DM_Sans, IBM_Plex_Mono, Instrument_Serif } from "next/font/google";
import "./globals.css";

const instrumentSerif = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  display: "swap",
  variable: "--font-instrument-serif",
});

const dmSans = DM_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-dm-sans",
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  display: "swap",
  variable: "--font-ibm-plex-mono",
});

export const metadata: Metadata = {
  title: { default: "TokenWise — AI Cost Optimizer", template: "%s | TokenWise" },
  description:
    "Estimate LLM costs, compare model pricing and explore workload optimization opportunities with TokenWise.",
  openGraph: {
    type: "website", title: "TokenWise — AI Cost Optimizer",
    description: "Estimate LLM costs and explore workload optimization opportunities with TokenWise.",
    siteName: "TokenWise",
  },
  twitter: {
    card: "summary", title: "TokenWise — AI Cost Optimizer",
    description: "Estimate LLM costs and explore workload optimization opportunities with TokenWise.",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${instrumentSerif.variable} ${dmSans.variable} ${ibmPlexMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}

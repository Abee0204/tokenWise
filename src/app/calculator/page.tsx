import type { Metadata } from "next";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { CalculatorForm } from "./calculator-form";

export const metadata: Metadata = {
  title: "Workload calculator | TokenWise",
  description: "Compare deterministic LLM workload cost estimates using published prices and documented assumptions.",
};

export default function CalculatorPage() {
  return (
    <>
      <SiteHeader />
      <main className="calculator-page">
        <div className="calculator-wrap">
          <Link href="/" className="calculator-back"><ArrowLeft size={15} aria-hidden="true" />Back to TokenWise</Link>
          <header className="calculator-intro">
            <p className="eyebrow"><span className="eyebrow-rule" /> WORKLOAD PROFILE</p>
            <h1 id="calculator-title" tabIndex={-1}>Tell us how you use AI.</h1>
            <p>Add the workloads you want to analyze. TokenWise estimates costs from published pricing and documented assumptions. Calculator drafts are saved in this browser. Descriptions are sent to Gemini only when you extract.</p>
            <span className="local-save-note"><ShieldCheck size={15} aria-hidden="true" />Saved locally on this device</span>
          </header>
          <CalculatorForm />
          <footer className="calculator-foot">Model prices can change. <Link href="/#methodology">Read the pricing methodology</Link> and see provider references in <code>PRICING_SOURCES.md</code>.</footer>
        </div>
      </main>
    </>
  );
}

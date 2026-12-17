import type { Metadata } from "next";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { CalculatorForm } from "./calculator-form";

export const metadata: Metadata = {
  title: "Workload calculator | TokenWise",
  description: "Describe your current LLM workloads and prepare them for cost analysis.",
};

export default function CalculatorPage() {
  return (
    <main className="min-h-screen bg-[#f7f9f7] px-4 py-8 text-slate-900 sm:px-6 lg:py-12">
      <div className="mx-auto max-w-6xl">
        <Link href="/" className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-emerald-800 focus-visible:outline-2 focus-visible:outline-emerald-700"><ArrowLeft size={16} aria-hidden="true" />Back to TokenWise</Link>
        <header className="mt-8 max-w-3xl">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-700">Workload profile</p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">Tell us how you use AI</h1>
          <p className="mt-3 text-base leading-7 text-slate-600">Add the workloads you want to understand. Your entries stay in this browser, and you can edit them any time.</p>
          <p className="mt-4 inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-900"><ShieldCheck size={15} aria-hidden="true" />Saved locally on this device</p>
        </header>
        <CalculatorForm />
        <footer className="mt-10 border-t border-slate-200 pt-5 text-xs leading-5 text-slate-500">Model prices can change. The repository includes <code>PRICING_SOURCES.md</code> with provider references and verification notes.</footer>
      </div>
    </main>
  );
}

import Link from "next/link";

export default function Home() {
  return (
    <main className="page-shell">
      <section className="hero" aria-labelledby="page-title">
        <p className="eyebrow">PROJECT FOUNDATION</p>
        <h1 id="page-title">TokenWise — LLM Cost Optimizer</h1>
        <p className="intro">A clearer view of your AI spend starts here.</p>
        <p className="status">Your project foundation is ready.</p>
        <p><Link href="/calculator" className="mt-6 inline-flex items-center rounded-lg bg-emerald-700 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800">Open workload calculator</Link></p>
      </section>
    </main>
  );
}

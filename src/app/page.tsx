import Link from "next/link";
import {
  ArrowDown, ArrowRight, ArrowUpRight, Braces, ChartNoAxesCombined, Scale,
} from "lucide-react";
import { SiteHeader } from "@/components/site-header";

const providers = ["OpenAI", "Anthropic", "Google Gemini", "Mistral", "DeepSeek", "Together AI"];

const costConcerns = [
  { number: "01", title: "Prices vary by provider", detail: "The same token volume can produce very different bills across model families and providers." },
  { number: "02", title: "One model does not fit every task", detail: "A workload may not need the most expensive model for every request, but quality still matters." },
  { number: "03", title: "Usage is hard to forecast", detail: "Request volume and prompt length turn small per-token prices into a moving monthly cost." },
  { number: "04", title: "Efficiency levers are easy to miss", detail: "Caching and asynchronous batch options can matter when a model and workload qualify." },
  { number: "05", title: "AI usage changes quickly", detail: "New features and adoption can raise API spend before teams have a clear baseline." },
];

const methods = [
  { number: "01", name: "Quality-aware model selection", detail: "The engine screens alternatives using task-specific catalog heuristics. These tiers are not benchmark guarantees; validate candidates with representative prompts.", status: "ENGINE ESTIMATE" },
  { number: "02", name: "Prompt caching", detail: "The estimate uses repeated input-prefix share, documented provider prices and an explicit cache-hit assumption. Unsupported combinations are excluded.", status: "CONDITIONAL ESTIMATE" },
  { number: "03", name: "Batch processing", detail: "Only the entered eligible request share and verified model-specific batch prices enter the estimate.", status: "CONDITIONAL ESTIMATE" },
  { number: "04", name: "Intelligent model routing", detail: "Routing uses an assumed easier-request share and keeps the selected quality screen. A full replacement can dominate routing under that same-threshold rule.", status: "ASSUMPTION-BASED" },
  { number: "05", name: "Committed capacity", detail: "A flat 20% list-price scenario is shown separately. It is not provider pricing, and minimum spend or unused capacity can offset it.", status: "HYPOTHETICAL" },
];

const faqs = [
  { question: "Is TokenWise free to use?", answer: "Yes. The workload form and deterministic cost estimates are available without an account. Calculator drafts are saved in this browser." },
  { question: "How accurate is this?", answer: "Results are estimates based on catalog prices and explicit assumptions. Real invoices can differ due to long-prompt distribution, provider tier, region, cache misses, contract terms and price changes. Model quality tiers are screening heuristics, not equivalent-output guarantees." },
  { question: "Is my data stored?", answer: "Calculator drafts are saved in this browser's localStorage. Optional AI extraction sends your description to Gemini when enabled. Consultation, price-drop and report requests save contact details privately; report requests also save the analysis. Report emails use Brevo when configured, or the selected alternative provider. Publishing requires separate consent, and anyone with the report link can view the public snapshot. Clearing browser site data removes the local draft." },
  { question: "Which AI providers are supported?", answer: "The catalog includes OpenAI, Anthropic, Google Gemini, Mistral, DeepSeek and Together AI. Inclusion in the catalog does not imply a partnership or endorsement." },
  { question: "Will switching models affect output quality?", answer: "It can. The engine uses task-specific quality heuristics, not prompt-level benchmarks. Test any candidate with representative workloads and your own quality checks before switching production traffic." },
];

function BrandMark({ className = "brand-mark" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 32 32" aria-hidden="true">
      <path d="M4 4h24v24H4z" fill="none" stroke="currentColor" strokeWidth="1.2" />
      <path d="M9 22V10h5.2c3.5 0 5.8 1.9 5.8 5.1s-2.3 5.1-5.8 5.1H9Zm4.8-3.2c1.3 0 2.1-.6 2.1-1.8s-.8-1.8-2.1-1.8h-1.1v3.6h1.1Z" fill="currentColor" />
      <path d="M22 10v12" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  );
}

function ProductPreview() {
  return (
    <figure className="hero-preview">
      <figcaption className="preview-label"><span>WORKLOAD COST STUDY</span><span>ILLUSTRATIVE · NOT LIVE</span></figcaption>
      <div className="analysis-panel">
        <div className="analysis-heading">
          <div><p className="mono-overline">MONTHLY OVERVIEW / EXAMPLE 01</p><h2>Estimated spend profile</h2></div>
          <span className="panel-mark"><ChartNoAxesCombined size={18} aria-hidden="true" /></span>
        </div>
        <div className="cost-comparison">
          <div className="cost-figure"><span>Current monthly cost</span><strong>$2,400</strong></div>
          <span className="comparison-rule" aria-hidden="true"><ArrowRight size={16} /></span>
          <div className="cost-figure cost-figure-emphasis"><span>Example optimized cost</span><strong>$1,560</strong></div>
        </div>
        <div className="saving-summary">
          <div><span>MONTHLY SAVINGS</span><strong>$840</strong></div>
          <div><span>ANNUAL SAVINGS</span><strong>$10,080</strong></div>
          <div><span>REDUCTION</span><strong>35%</strong></div>
        </div>
        <div className="breakdown-title"><span>ILLUSTRATIVE SAVINGS BREAKDOWN</span><span>PER MONTH</span></div>
        <div className="breakdown-list" aria-label="Illustrative monthly savings breakdown">
          <div className="breakdown-row"><span>Model selection</span><span className="bar-track"><i style={{ width: "100%" }} /></span><strong>$480</strong></div>
          <div className="breakdown-row"><span>Prompt caching</span><span className="bar-track"><i style={{ width: "38%" }} /></span><strong>$180</strong></div>
          <div className="breakdown-row"><span>Batch processing</span><span className="bar-track"><i style={{ width: "25%" }} /></span><strong>$120</strong></div>
          <div className="breakdown-row"><span>Model routing</span><span className="bar-track"><i style={{ width: "13%" }} /></span><strong>$60</strong></div>
        </div>
        <p className="panel-disclaimer">Sample arithmetic for layout only. No TokenWise analysis or recommendation produced these figures.</p>
      </div>
      <span className="preview-index">FIG. 01 <span>Illustrative analysis interface</span></span>
    </figure>
  );
}

function CostDiagram() {
  return (
    <div className="cost-diagram" role="img" aria-label="Line diagram showing workload inputs flowing through pricing and quality checks into a cost comparison">
      <svg viewBox="0 0 520 360" aria-hidden="true">
        <path className="diagram-structure" d="M52 35v288h416M52 90h111m0 0v70m0-70h155m0 0v102m0-102h149M163 160h95m0 0v90m0-90h155m0 0v72m0-72h99M258 250h110m0 0v48m0-48h145" />
        <path className="diagram-accent" d="M52 90h111m0 70h95m0 0v90h110m0 0v48h145" />
        <circle cx="52" cy="90" r="5" /><circle cx="163" cy="90" r="5" /><circle cx="163" cy="160" r="5" /><circle cx="258" cy="160" r="5" /><circle cx="258" cy="250" r="5" /><circle cx="368" cy="250" r="5" /><circle cx="368" cy="298" r="5" /><circle cx="513" cy="298" r="5" />
      </svg>
      <div className="diagram-label diagram-label-a"><span>01</span> REQUESTS</div>
      <div className="diagram-label diagram-label-b"><span>02</span> TOKENS</div>
      <div className="diagram-label diagram-label-c"><span>03</span> QUALITY BAR</div>
      <div className="diagram-label diagram-label-d"><span>04</span> PRICE CONTEXT</div>
      <div className="diagram-label diagram-label-e"><span>05</span> COST VIEW</div>
      <p>Workload inputs<br />before recommendations</p>
    </div>
  );
}

function Footer() {
  return (
    <footer className="site-footer">
      <div className="footer-main">
        <div className="footer-brand-block">
          <Link className="brand footer-brand" href="/" aria-label="TokenWise home"><BrandMark /><span>TokenWise</span></Link>
          <p>Independent cost analysis for teams building with AI.</p>
          <a className="github-link" href="https://github.com/Abee0204/tokenWise" target="_blank" rel="noreferrer">GitHub repository <ArrowUpRight size={14} aria-hidden="true" /></a>
        </div>
        <div className="footer-nav-group"><span>PRODUCT</span><nav aria-label="Product navigation">
          <Link href="/#how-it-works">How it works</Link><Link href="/#features">Features</Link><Link href="/#methodology">Methodology</Link><Link href="/#faq">FAQ</Link><Link href="/calculator">Calculator</Link>
        </nav></div>
      </div>
      <div className="footer-bottom"><span>© {new Date().getFullYear()} TokenWise</span><span>Independent tool · Provider names belong to their respective owners</span></div>
    </footer>
  );
}

export default function Home() {
  return (
    <>
      <SiteHeader />
      <main>
        <section className="hero-section" aria-labelledby="hero-title">
          <div className="hero-inner">
            <div className="hero-copy">
              <p className="eyebrow"><span className="eyebrow-rule" /> AI COST OPTIMIZATION</p>
              <h1 id="hero-title">Stop guessing<br /><em>AI costs.</em></h1>
              <p className="hero-subtitle">Understand your AI spending, compare model pricing and discover practical ways to reduce your API costs.</p>
              <div className="hero-actions">
                <Link href="/calculator" className="button button-primary">Analyze my workload <ArrowUpRight size={17} aria-hidden="true" /></Link>
                <a href="#how-it-works" className="text-link">See how it works <ArrowDown size={14} aria-hidden="true" /></a>
              </div>
              <p className="hero-assurance">Free to use <span>·</span> No account required <span>·</span> Based on published pricing</p>
            </div>
            <ProductPreview />
          </div>
          <a className="hero-scroll" href="#providers" aria-label="Scroll to explore supported providers"><span>SCROLL TO EXPLORE</span><ArrowDown size={14} aria-hidden="true" /></a>
        </section>

        <section className="provider-strip" id="providers" aria-label="Providers in the TokenWise catalog">
          <div className="provider-inner"><p>PRICING CATALOG</p><div className="provider-list">{providers.map((provider) => <span key={provider}>{provider}</span>)}</div></div>
          <p className="provider-note">Names identify catalog entries; no endorsement or partnership is implied.</p>
        </section>

        <section className="section intro-section" aria-labelledby="intro-title">
          <div className="section-kicker"><span>01</span><span>THE PROBLEM</span></div>
          <div className="intro-grid">
            <div className="intro-heading"><p className="eyebrow"><span className="eyebrow-rule" /> A CLEARER COST PICTURE</p><h2 id="intro-title">Clarity in<br />the cost <em>of AI.</em></h2><p className="intro-deck">A useful cost decision starts with the shape of the work: what comes in, what goes out and how much quality the task requires.</p></div>
            <div className="intro-detail"><p>TokenWise helps developers and businesses understand LLM spending, compare published model prices and identify opportunities worth evaluating against workload quality requirements.</p><CostDiagram /></div>
          </div>
        </section>

        <section className="section why-section" aria-labelledby="why-title">
          <div className="section-heading"><div><p className="eyebrow"><span className="eyebrow-rule" /> THE COST PROBLEM</p><h2 id="why-title">Better models.<br /><em>Smarter spending.</em></h2></div><p className="section-aside">AI bills are shaped by choices across models, prompts and request patterns—not one price per call.</p></div>
          <div className="concern-list">{costConcerns.map((item) => <article className="concern-row" key={item.number}><span className="row-number">{item.number}</span><h3>{item.title}</h3><p>{item.detail}</p><ArrowUpRight size={15} aria-hidden="true" /></article>)}</div>
        </section>

        <section className="section process-section" id="how-it-works" aria-labelledby="process-title">
          <div className="section-heading"><div><p className="eyebrow"><span className="eyebrow-rule" /> A PRACTICAL SEQUENCE</p><h2 id="process-title">From workload<br />to <em>clearer choices.</em></h2></div><p className="section-aside">The calculator now compares deterministic estimates. Quality outcomes, provider invoices and saved reports still require independent verification or future services.</p></div>
          <div className="process-list">
            <article className="process-step"><span className="process-number">01</span><div className="process-symbol"><Braces size={19} aria-hidden="true" /></div><div><h3>Describe your workload</h3><p>Enter model usage, request volumes, token consumption and quality requirements. The calculator validates and saves this profile in your browser.</p></div><span className="step-state is-available">Available</span></article>
            <article className="process-step"><span className="process-number">02</span><div className="process-symbol"><Scale size={19} aria-hidden="true" /></div><div><h3>Analyze your costs</h3><p>The deterministic engine compares catalog prices and applies eligible model, cache and batch scenarios under documented assumptions.</p></div><span className="step-state is-available">Available</span></article>
              <article className="process-step"><span className="process-number">03</span><div className="process-symbol"><ChartNoAxesCombined size={19} aria-hidden="true" /></div><div><h3>Review potential savings</h3><p>See per-workload estimates, quality-screened alternatives, incremental attribution and the assumptions behind each result. You can opt to save a private analysis for a future report email.</p></div><span className="step-state is-available">Available</span></article>
          </div>
        </section>

        <section className="method-section" id="methodology" aria-labelledby="method-title">
          <div className="section method-inner">
            <div className="method-heading"><p className="eyebrow"><span className="eyebrow-rule" /> COST LEVERS, WITH CONDITIONS</p><h2 id="method-title">Methods worth<br /><em>measuring.</em></h2><p>Each estimate depends on workload behavior, quality heuristics and provider terms. The report exposes assumptions and keeps hypothetical commitment savings separate.</p></div>
            <div className="method-table">
              {methods.map((method) => <article className="method-row" key={method.number}><span className="row-number">{method.number}</span><h3>{method.name}</h3><p>{method.detail}</p><span className="method-status">{method.status}</span></article>)}
            </div>
          </div>
        </section>

        <section className="section features-section" id="features" aria-labelledby="features-title">
          <div className="audience-layout"><div className="audience-copy"><p className="eyebrow"><span className="eyebrow-rule" /> FOR TEAMS BUILDING WITH AI</p><h2 id="features-title">Built for teams<br />that <em>ship with AI.</em></h2><p>Independent developers, AI startups, engineering teams, technical founders and businesses using LLM APIs need a reliable picture of usage before changing a production workflow.</p><Link className="text-link" href="/calculator">Describe a workload <ArrowUpRight size={15} aria-hidden="true" /></Link></div><div className="audience-note"><div className="audience-line-art" aria-hidden="true"><span /><span /><span /><span /><i /><i /><i /></div><span className="mono-overline">A TOOL FOR DECISIONS, NOT PROMISES</span><p>Start with published prices and the work your system actually does. Keep quality requirements visible when assessing a lower-cost option.</p></div></div>
        </section>

        <section className="section faq-section" id="faq" aria-labelledby="faq-title">
          <div className="faq-layout"><div className="faq-intro"><p className="eyebrow"><span className="eyebrow-rule" /> FAQ</p><h2 id="faq-title">Questions,<br /><em>answered.</em></h2><p>Clear limits are part of a useful cost tool.</p></div><div className="faq-list">{faqs.map((faq) => <details name="landing-faq" className="faq-item" key={faq.question}><summary>{faq.question}<span className="faq-plus" aria-hidden="true" /></summary><p>{faq.answer}</p></details>)}</div></div>
        </section>

        <section className="final-cta" aria-labelledby="closing-title"><div className="closing-art" aria-hidden="true"><span /><span /><span /><i /><i /></div><div className="closing-content"><p className="eyebrow"><span className="eyebrow-rule" /> BEGIN WITH THE WORKLOAD</p><h2 id="closing-title">Make every<br /><em>token count.</em></h2><p>Understand your AI costs before they become unnecessary expenses.</p><Link href="/calculator" className="button button-olive">Analyze my workload <ArrowUpRight size={17} aria-hidden="true" /></Link></div><span className="closing-index">TOKENWISE / 01—05</span></section>
      </main>
      <Footer />
    </>
  );
}




// Record the public application without submitting any provider or write requests.
// Run from the repository root with Node 24 and Chrome installed.
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { appendFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { appendClosing } from "./append-closing.mjs";

const origin = "https://token-wise-six.vercel.app";
const report = origin + "/reports/58235945-c54f-48fc-852b-37a52a3b55b5";
const root = process.cwd();
const output = path.join(root, "docs/demo/tokenwise-demo.mp4");
const scratch = path.join(root, ".verification");
const chrome = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const escape = s => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
await mkdir(scratch, { recursive: true });
await mkdir(path.dirname(output), { recursive: true });
const profile = await mkdtemp(path.join(scratch, "demo-chrome-"));
const engine = await readFile("src/lib/tokenwise/engine/index.ts", "utf8");
const catalog = await readFile("src/lib/tokenwise/model-catalog.ts", "utf8");
const notes = (title, lines) => '<!doctype html><meta charset="utf-8"><style>body{margin:0;padding:65px;background:#2c2018;color:#e8d4b9;font:22px Arial,sans-serif}h1{font:56px Georgia,serif;margin:18px 0 32px}small{color:#a4a16a;letter-spacing:3px}pre{white-space:pre-wrap;font:20px/1.5 Consolas,monospace;color:#bba78f;border-top:1px solid #78604a;padding-top:24px}</style><small>TOKENWISE / ENGINEERING NOTES</small><h1>' + escape(title) + '</h1><pre>' + escape(lines) + '</pre>';
let saved = false;
const server = createServer(async (req, res) => {
  if (req.method === "POST" && req.url === "/chunk") {
    const chunks = []; for await (const chunk of req) chunks.push(chunk);
    await appendFile(output, Buffer.concat(chunks)); res.end("ok"); return;
  }
  if (req.method === "GET" && req.url === "/recorder") {
    res.setHeader("Content-Type", "text/html"); res.end("<!doctype html><canvas width=1280 height=720></canvas>"); return;
  }
  if (req.method === "GET" && req.url === "/preview") {
    // Display the actual production image in a labelled local viewer.
    try {
      const image = await fetch(report + "/preview", { signal: AbortSignal.timeout(10000) });
      if (!image.ok || !image.headers.get("content-type")?.startsWith("image/png")) throw Error("Preview unavailable");
      const bytes = Buffer.from(await image.arrayBuffer());
      res.setHeader("Content-Type", "text/html");
      res.end('<!doctype html><meta charset="utf-8"><style>body{background:#2c2018;color:#e8d4b9;margin:36px 70px;font:20px Arial}img{display:block;max-width:100%;max-height:560px;margin:16px auto}small{color:#a4a16a;letter-spacing:2px}</style><small>TOKENWISE / PRODUCTION SOCIAL PREVIEW</small><img alt="Actual production report preview" src="data:image/png;base64,' + bytes.toString("base64") + '">');
    } catch { res.writeHead(502).end("Preview unavailable"); }
    return;
  }
  if (req.method === "GET" && req.url?.startsWith("/notes/")) {
    const key = req.url.slice(7);
    const sections = {
      engine: ["Deterministic optimization", "Source: src/lib/tokenwise/engine/index.ts\n\n" + engine.split("\n").slice(0, 19).join("\n")],
      catalog: ["Versioned pricing catalog", "Source: src/lib/tokenwise/model-catalog.ts\n\n" + catalog.split("\n").slice(0, 19).join("\n")],
      services: ["Service boundaries", "Next.js + TypeScript  ·  Application and server routes\nGemini                 ·  Structured workload extraction\nSupabase               ·  Private persistence and atomic controls\nBrevo                  ·  Transactional report email\n\n137 local automated tests passed.\nRecorded mobile Lighthouse: landing 100 / 100 / 100;\ncalculator 99 / 100 / 100 (performance / accessibility / best practices).\nRemote CI for this revision could not be verified."]
    };
    if (!sections[key]) { res.writeHead(404).end(); return; }
    res.setHeader("Content-Type", "text/html"); res.end(notes(...sections[key])); return;
  }
  res.writeHead(404).end();
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const local = "http://127.0.0.1:" + server.address().port;
const child = spawn(chrome, ["--headless=new", "--disable-gpu", "--no-first-run", "--disable-background-networking",
  "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows",
  "--remote-debugging-port=0", "--user-data-dir=" + profile, "about:blank"],
  { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
const sockets = [];
async function connect(url) {
  const ws = new WebSocket(url); sockets.push(ws);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let seq = 0; const pending = new Map();
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++seq;
    const timer = setTimeout(() => { pending.delete(id); reject(Error("CDP timeout: " + method)); }, 30000);
    pending.set(id, { resolve, reject, timer }); ws.send(JSON.stringify({ id, method, params }));
  });
  ws.onmessage = ({ data }) => {
    const msg = JSON.parse(data); const p = pending.get(msg.id);
    if (p) {
      pending.delete(msg.id); clearTimeout(p.timer);
      if (msg.error) p.reject(Error(msg.error.message));
      else p.resolve(msg.result);
    }
    if (msg.method === "Fetch.requestPaused") {
      const { requestId, request } = msg.params;
      // Block all non-read requests, including accidental application API submissions.
      void send(request.method === "GET" || request.method === "HEAD" ? "Fetch.continueRequest" : "Fetch.failRequest",
        request.method === "GET" || request.method === "HEAD" ? { requestId } : { requestId, errorReason: "BlockedByClient" }).catch(() => {});
    }
  };
  async function evaluate(expression) {
    const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw Error("Browser evaluation failed");
    return r.result.value;
  }
  async function wait(expression) {
    for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(250); }
    throw Error("Browser condition timed out");
  }
  return { send, evaluate, wait };
}
try {
  const endpoint = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error("Chrome startup timeout")), 20000);
    child.once("error", reject);
    child.stderr.on("data", b => {
      const m = String(b).match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) { clearTimeout(timer); resolve(m[1]); }
    });
  });
  const debug = "http://" + new URL(endpoint).host;
  const pages = await (await fetch(debug + "/json/list")).json();
  const app = await connect(pages.find(p => p.type === "page").webSocketDebuggerUrl);
  await app.send("Page.enable"); await app.send("Runtime.enable"); await app.send("Fetch.enable", { patterns: [{ urlPattern: "*" }] });
  await app.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 650, deviceScaleFactor: 1, mobile: false });
  const recPage = await (await fetch(debug + "/json/new?" + encodeURIComponent(local + "/recorder"), { method: "PUT" })).json();
  const rec = await connect(recPage.webSocketDebuggerUrl);
  await rec.wait("!!document.querySelector('canvas')");
  async function navigate(url, selector) {
    await app.send("Page.navigate", { url });
    await app.wait("location.href===" + JSON.stringify(new URL(url).href) + " && !!document.querySelector(" + JSON.stringify(selector) + ")");
  }
  const click = async text => app.evaluate("Array.from(document.querySelectorAll('button,a')).find(e=>e.textContent.trim().includes(" + JSON.stringify(text) + "))?.click()");
  const scroll = async selector => app.evaluate("document.querySelector(" + JSON.stringify(selector) + ")?.scrollIntoView({behavior:'smooth',block:'start'})");
  const fields = async (index, values) => app.evaluate("((values)=>{for(const [key,value] of Object.entries(values)){const el=document.querySelector('[name=\"workloads." + index + ".'+key+'\"]');if(!el)continue;const proto=el.tagName==='SELECT'?HTMLSelectElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(el,value);el.dispatchEvent(new Event(el.tagName==='SELECT'?'change':'input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));}})(" + JSON.stringify(values) + ")");
  await navigate(origin + "/", "h1");
  await writeFile(output, Buffer.alloc(0)); saved = true;
  await rec.evaluate("(async()=>{const c=document.querySelector('canvas'),x=c.getContext('2d');window.caption='';window.frame=null;window.paint=()=>{x.fillStyle='#2c2018';x.fillRect(0,0,1280,720);if(window.frame)x.drawImage(window.frame,0,0,1280,650);x.fillStyle='#382a20';x.fillRect(0,650,1280,70);x.fillStyle='#a4a16a';x.fillRect(0,650,1280,2);x.font='22px Arial';x.fillStyle='#e8d4b9';x.fillText(window.caption,32,694,1216);};window.paint();window.tick=setInterval(window.paint,66);const stream=c.captureStream(15);window.rec=new MediaRecorder(stream,{mimeType:'video/mp4;codecs=avc1.42001E',videoBitsPerSecond:2500000});window.queue=Promise.resolve();rec.ondataavailable=e=>{if(e.data.size)window.queue=window.queue.then(()=>fetch('/chunk',{method:'POST',body:e.data}));};rec.start(1000);return true})()");
  async function caption(text) { await rec.evaluate("window.caption=" + JSON.stringify(text)); }
  async function frame() {
    const shot = await app.send("Page.captureScreenshot", { format: "jpeg", quality: 82, fromSurface: true });
    await rec.evaluate("new Promise((resolve,reject)=>{const i=new Image();i.onload=()=>{window.frame=i;window.paint();resolve(true)};i.onerror=reject;i.src='data:image/jpeg;base64," + shot.data + "'})");
  }
  let last = 0;
  const start = Date.now();
  async function until(seconds) {
    while ((Date.now() - start) / 1000 < seconds) {
      await frame(); await sleep(180);
    }
    last = seconds;
  }
  async function scene(time, text, action) {
    await until(time); await caption(text); if (action) await action();
    console.log("Scene", time, text);
  }
  await scene(0, "TokenWise | Free LLM cost optimization for engineering teams");
  await scene(8, "Explore the workflow or start a calculation from the landing page.", () => scroll("#how-it-works"));
  await scene(15, "The calculator accepts your own usage estimates.", () => navigate(origin + "/calculator", "#calculator-workloads"));
  await scene(20, "Manual entry | Set the model, task and monthly usage.", async () => {
    await fields(0, { modelId: "openai:gpt-6.3-astra", monthlyRequests: "10000", averageInputTokens: "1200", averageOutputTokens: "300", repeatedPrefixPercent: "20", batchEligiblePercent: "30" });
  });
  await scene(29, "Repeated prefixes and batch eligibility are workload-specific.", () => scroll(".workload-grid"));
  await scene(36, "Duplicate a profile to compare a second workload.", async () => {
    await click("Duplicate"); await app.wait("document.querySelectorAll('.workload-card').length===2");
    await fields(1, { providerId: "anthropic" }); await sleep(500);
    await app.evaluate("(()=>{const e=document.querySelector('[name=\"workloads.1.modelId\"]');if(e&&e.options.length>1){e.value=e.options[1].value;e.dispatchEvent(new Event('change',{bubbles:true}))}})()");
    await fields(1, { monthlyRequests: "2500", averageInputTokens: "2400", averageOutputTokens: "500", repeatedPrefixPercent: "10", batchEligiblePercent: "60" });
    await scroll(".workload-card:nth-of-type(2)");
  });
  await scene(45, "AI intake | Describe usage in plain English.", async () => { await click("Describe with AI"); await app.wait("!!document.querySelector('#intake-description')"); await scroll(".input-mode"); });
  await scene(53, "Gemini drafts fields for review; this demo does not submit a request.", async () => { await click("Use example"); await scroll(".intake-panel"); });
  await scene(62, "Review explicit, inferred and unresolved fields before importing.", () => scroll(".intake-actions"));
  await scene(70, "Return to the manually configured workloads.", async () => { await click("Use manual entry"); await app.wait("!document.querySelector('#intake-description')"); await scroll(".workload-controls"); });
  await scene(76, "Calculate savings | The deterministic engine uses catalog pricing.", async () => { await click("Calculate savings"); await app.wait("!!document.querySelector('.financial-overview')"); await scroll(".financial-overview"); });
  console.log("Displayed financial values", await app.evaluate("Array.from(document.querySelectorAll('.financial-overview dd')).map(e=>e.textContent)"));
  await scene(84, "Compare current and optimized monthly costs on the same scale.", () => scroll(".comparison-section"));
  await scene(92, "Savings are attributed to model choice, caching, batching and routing.", () => scroll(".breakdown-section"));
  await scene(101, "Inspect workload recommendations and model trade-offs.", () => scroll(".recommendations-section"));
  await scene(108, "Expand a workload to inspect alternatives and quality trade-offs.", async () => {
    await app.evaluate("document.querySelector('.workload-explanation details')?.setAttribute('open','')");
    await scroll(".workload-explanations");
  });
  await scene(115, "Committed capacity is a separate hypothetical scenario.", () => scroll(".commitment-section"));
  await scene(122, "Email is optional. Publication requires separate consent.", async () => { await scroll(".report-cta"); });
  await scene(128, "Share report explains what becomes public before publishing.", async () => { await scroll(".share-report"); await click("Share report"); });
  await scene(135, "Existing public report | /reports/58235945-c54f-48fc-852b-37a52a3b55b5", () => navigate(report, ".shared-report-page"));
  await scene(142, "This immutable snapshot contains no contact details.", () => scroll(".shared-figures"));
  await scene(148, "Social previews use the stored report snapshot.", () => navigate(local + "/preview", "img"));
  await scene(154, "Engineering notes | Next.js, TypeScript and the deterministic engine.", () => navigate(local + "/notes/engine", "h1"));
  await scene(163, "Pricing is versioned in the model catalog.", () => navigate(local + "/notes/catalog", "h1"));
  await scene(172, "Server-side controls protect database and provider operations.", () => navigate(local + "/notes/services", "h1"));
  await scene(180, "TokenWise | token-wise-six.vercel.app");
  await until(185);
  await rec.evaluate("(async()=>{await new Promise(resolve=>{rec.onstop=resolve;rec.stop()});await window.queue;clearInterval(window.tick);return true})()");
  await appendClosing(output);
  console.log("Recording saved", output, "seconds", last);
} finally {
  for (const ws of sockets) ws.close();
  child.kill(); await sleep(1500);
  server.close();
  if (path.dirname(profile) === scratch && path.basename(profile).startsWith("demo-chrome-"))
    await rm(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }).catch(() => {});
  if (!saved) console.log("No recording was started.");
}

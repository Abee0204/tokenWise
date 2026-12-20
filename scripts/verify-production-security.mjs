import { spawn } from "node:child_process";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { createServer } from "node:net";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import nextEnv from "@next/env";
import { createClient } from "@supabase/supabase-js";

// Requires a prior production build. Writes only one uniquely keyed test report
// and its rate bucket to the explicitly confirmed isolated project.
nextEnv.loadEnvConfig(process.cwd(), true, { info() {}, error() {} });
const env = process.env;
const url = env.TOKENWISE_TEST_SUPABASE_URL?.trim();
const key = env.TOKENWISE_TEST_SUPABASE_SECRET_KEY?.trim();
const mainKey = env.SUPABASE_SECRET_KEY?.trim() || env.SUPABASE_SERVICE_ROLE_KEY?.trim();
const ref = url?.match(/^https:\/\/([a-z0-9]{20})\.supabase\.co\/?$/)?.[1];
const mainRef = env.SUPABASE_URL?.trim().match(/^https:\/\/([a-z0-9]{20})\.supabase\.co\/?$/)?.[1];
if (!ref || !mainRef || ref === mainRef || !key || !mainKey || key === mainKey ||
    key.startsWith("sb_publishable_") || !process.argv.includes(`--confirm-isolated-project=${ref}`)) {
  throw new Error("Distinct test credentials and explicit test project confirmation required.");
}
const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const secret = randomBytes(32).toString("hex");
const ip = "192.0.2.123";
const hash = createHmac("sha256", secret).update(`ip:v1:${ip}`).digest("hex");
const creationKey = randomUUID();
const root = path.resolve(".verification");
await mkdir(root, { recursive: true });
const manifest = path.join(root, `production-smoke-${creationKey}.json`);
await writeFile(manifest, JSON.stringify({ project: ref, creationKey, rateHash: hash, cleanupComplete: false }));
const workload = {
  providerId: "openai", modelId: "openai:gpt-6.3-astra", monthlyRequests: 10000,
  averageInputTokens: 1000, averageOutputTokens: 500, taskType: "Chat",
  qualityRequirement: "Cheapest that works", repeatedPrefixPercent: 0, batchEligiblePercent: 0,
};
const check = (ok, message) => { if (!ok) throw new Error(message); };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const listener = createServer();
await new Promise((resolve) => listener.listen(0, "127.0.0.1", resolve));
const port = listener.address().port;
await new Promise((resolve) => listener.close(resolve));
const origin = `http://127.0.0.1:${port}`;
let server, chrome, socket, profile, reportId, cleaned = false;
try {
  server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(port)], {
    windowsHide: true, stdio: "ignore", env: { ...env, NODE_ENV: "production", NEXT_TELEMETRY_DISABLED: "1",
      VERCEL: "1", VERCEL_ENV: "production", SUPABASE_URL: url, SUPABASE_SECRET_KEY: key,
      SUPABASE_SERVICE_ROLE_KEY: "", RATE_LIMIT_SECRET: secret, TOKENWISE_PUBLIC_URL: "https://tokenwise.example",
      GEMINI_INTAKE_ENABLED: "false", GEMINI_PRODUCTION_ENABLED: "false", GEMINI_API_KEY: "",
      RESEND_ENABLED: "false", RESEND_API_KEY: "" },
  });
  let page;
  for (let i = 0; i < 120; i++) {
    try { page = await fetch(origin); break; } catch { await sleep(500); }
  }
  check(page?.ok, "Production server unavailable.");
  for (const header of ["content-security-policy", "x-content-type-options", "x-frame-options",
    "referrer-policy", "permissions-policy", "strict-transport-security"]) check(page.headers.has(header), "Missing security header.");
  const post = (route, body, headers = {}) => fetch(origin + route, { method: "POST",
    headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) });
  check((await post("/api/intake", { description: "Synthetic" })).status === 404, "Intake is enabled.");
  check((await post("/api/reports", {}, { origin: "https://evil.example" })).status === 403, "Origin check failed.");
  const created = await post("/api/reports", { creationKey, publish: true, workloads: [workload] },
    { "x-vercel-forwarded-for": ip });
  check(created.status === 201, "Synthetic report creation failed.");
  reportId = (await created.json()).id;
  const png = await fetch(`${origin}/reports/${reportId}/preview`);
  check(png.ok && png.headers.get("content-type") === "image/png", "Preview unavailable.");
  const bytes = Buffer.from(await png.arrayBuffer());
  check(bytes.readUInt32BE(16) === 1200 && bytes.readUInt32BE(20) === 630, "Invalid preview dimensions.");

  profile = await mkdtemp(path.join(root, "chrome-security-"));
  chrome = spawn(env.CHROME_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    ["--headless=new", "--disable-gpu", "--no-first-run", "--disable-background-networking",
      "--disable-component-update", "--disable-sync", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank"],
    { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
  const endpoint = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Chrome startup timed out.")), 20000);
    chrome.once("error", reject);
    chrome.stderr.on("data", (chunk) => {
      const match = String(chunk).match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (match) { clearTimeout(timer); resolve(match[1]); }
    });
  });
  const pages = await (await fetch(`http://${new URL(endpoint).host}/json/list`)).json();
  socket = new WebSocket(pages.find((p) => p.type === "page").webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let sequence = 0;
  const pending = new Map();
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data), waiter = pending.get(message.id);
    if (!waiter) return;
    pending.delete(message.id); clearTimeout(waiter.timer);
    if (message.error) waiter.reject(new Error("Chrome command failed.")); else waiter.resolve(message.result);
  };
  const command = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error("Chrome command timed out.")); }, 60000);
    pending.set(id, { resolve, reject, timer }); socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expression) => {
    const result = await command("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true });
    check(!result.exceptionDetails, "Browser evaluation failed.");
    return result.result.value;
  };
  const waitFor = async (expression) => {
    for (let i = 0; i < 120; i++) { if (await evaluate(expression)) return; await sleep(500); }
    throw new Error("Browser condition timed out.");
  };
  await command("Page.enable");
  await command("Page.addScriptToEvaluateOnNewDocument", { source:
    "window.__violations=[];addEventListener('securitypolicyviolation',e=>window.__violations.push([e.violatedDirective, /^https?:/.test(e.blockedURI)?new URL(e.blockedURI).origin:e.blockedURI, /^https?:/.test(e.sourceFile)?new URL(e.sourceFile).pathname:'',e.lineNumber]));" });
  await command("Page.navigate", { url: origin });
  await waitFor("!!document.querySelector('.header-cta')");
  await evaluate("document.querySelector('.header-cta').click()");
  await waitFor("!!document.querySelector('#calculator-workloads button[type=submit]:not(:disabled)')");
  await evaluate(`(() => {
    const values={modelId:"openai:gpt-6.3-astra",taskType:"Chat",qualityRequirement:"Cheapest that works",
      monthlyRequests:"10000",averageInputTokens:"1000",averageOutputTokens:"500"};
    for(const [name,value] of Object.entries(values)){
      const el=document.querySelector('[name="workloads.0.'+name+'"]');
      const proto=el.tagName==="SELECT"?HTMLSelectElement.prototype:HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto,"value").set.call(el,value);
      el.dispatchEvent(new Event(el.tagName==="SELECT"?"change":"input",{bubbles:true}));
      el.dispatchEvent(new Event("change",{bubbles:true}));
    }
  })()`);
  await waitFor("localStorage.getItem('tokenwise:calculator-draft')?.includes('10000')");
  await evaluate("document.querySelector('#calculator-workloads').requestSubmit()");
  await waitFor("!!document.querySelector('.financial-overview')");
  const calculatorViolations = await evaluate("window.__violations");
  check(calculatorViolations.length === 0, `Calculator CSP violation: ${JSON.stringify(calculatorViolations)}.`);
  await command("Page.navigate", { url: `${origin}/reports/${reportId}` });
  await waitFor("!!document.querySelector('.shared-report-page h1')");
  check(await evaluate("window.__violations.length === 0"), "Report CSP violation.");
  check(await evaluate("!!document.querySelector('.shared-actions button')"), "Report controls unavailable.");
  await command("Browser.grantPermissions", { origin, permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"] });
  await command("Page.bringToFront");
  await sleep(1500);
  await evaluate("document.querySelector('.shared-actions button').click()");
  await waitFor("document.body.innerText.includes('Report link copied.')");
  console.log("Passed: production headers, origin and intake gates, calculator interaction, public report, clipboard and PNG preview.");
} finally {
  socket?.close(); chrome?.kill(); server?.kill();
  // Recover even if the POST succeeded but its response was lost.
  const found = await db.from("reports").select("id,creation_key").eq("creation_key", creationKey).maybeSingle()
    .abortSignal(AbortSignal.timeout(15000));
  if (found.error) throw new Error(`Review synthetic creation key ${creationKey}.`);
  if (found.data) {
    reportId = found.data.id;
    const deleted = await db.from("reports").delete().eq("id", reportId).eq("creation_key", creationKey)
      .abortSignal(AbortSignal.timeout(15000));
    if (deleted.error) throw new Error(`Review synthetic report ${reportId}.`);
  }
  const bucket = await db.from("rate_limits").delete().eq("scope", "report_creation").eq("ip_hash", hash)
    .abortSignal(AbortSignal.timeout(15000));
  if (bucket.error) throw new Error(`Review synthetic rate hash ${hash}.`);
  cleaned = true;
  await writeFile(manifest, JSON.stringify({ project: ref, creationKey, reportId, rateHash: hash, cleanupComplete: cleaned }));
  if (profile && path.dirname(profile) === root && path.basename(profile).startsWith("chrome-security-")) {
    await sleep(1000);
    await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 250 });
  }
  console.log(`Identifier manifest: ${path.relative(process.cwd(), manifest)}`);
}

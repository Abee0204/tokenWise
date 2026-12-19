import { fork, spawn } from "node:child_process";
import { createServer as createHttpServer } from "node:http";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { cp, mkdir, mkdtemp, rm, symlink, unlink } from "node:fs/promises";
import { readFileSync, writeFileSync, unlinkSync, mkdirSync } from "node:fs";
import path from "node:path";
import nextEnv from "@next/env";
import { createClient } from "@supabase/supabase-js";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const assert = (condition, message) => { if (!condition) throw new Error(message); };

// The child serves only the isolated project on loopback with a separate Next build directory.
if (process.argv.includes("--serve-isolated")) {
  assert(process.env.TW_VERIFY_SERVER === "1" &&
    process.env.SUPABASE_URL === process.env.TOKENWISE_TEST_SUPABASE_URL &&
    process.env.SUPABASE_SECRET_KEY === process.env.TOKENWISE_TEST_SUPABASE_SECRET_KEY &&
    process.env.RESEND_ENABLED === "false" && process.env.GEMINI_INTAKE_ENABLED === "false",
  "Isolated server configuration required.");
  const originalFetch = globalThis.fetch;
  let failDatabase = false;
  process.on("message", (message) => {
    if (typeof message?.failDatabase === "boolean") {
      failDatabase = message.failDatabase;
      process.send?.({ databaseFailureMode: failDatabase });
    }
  });
  globalThis.fetch = async (input, init) => {
    const u = new URL(String(input instanceof Request ? input.url : input));
    if ((u.hostname.endsWith(".supabase.co") && u.origin !== process.env.SUPABASE_URL) ||
      u.hostname === "api.resend.com" || u.hostname === "generativelanguage.googleapis.com") {
      throw new Error("External request blocked");
    }
    if (failDatabase && u.origin === process.env.SUPABASE_URL) {
      return Response.json({ message: "Synthetic database outage" }, { status: 503 });
    }
    try {
      const response = await originalFetch(input, init);
      if (u.hostname.endsWith(".supabase.co") && !response.ok && response.status !== 409) {
        process.send?.({ diagnostic: `Database HTTP ${response.status}` });
      }
      return response;
    } catch (error) {
      const code = error?.cause?.code ?? error?.name;
      process.send?.({ diagnostic: `Fetch failure: ${typeof code === "string" && /^[A-Za-z0-9_]{1,50}$/.test(code) ? code : "unknown"}` });
      throw error;
    }
  };
  const http = createHttpServer();
  await new Promise((resolve) => http.listen(0, "localhost", resolve));
  const port = http.address().port;
  const { default: next } = await import("next");
  const app = next({ dev: true, dir: process.env.TW_VERIFY_WORKSPACE, hostname: "localhost", port });
  try { await app.prepare(); } catch (error) {
    const message = String(error?.message ?? "");
    process.send?.({ startupError: /distDir|directory/i.test(message) ? "build directory" :
      /EACCES|EPERM|permission/i.test(message) ? "filesystem permission" :
        /font/i.test(message) ? "font loading" : "Next initialization" });
    http.close();
    process.exitCode = 1;
    throw new Error("Isolated server initialization failed");
  }
  const handle = app.getRequestHandler();
  http.on("request", (req, res) => void handle(req, res));
  process.send?.({ port });
} else {
  nextEnv.loadEnvConfig(process.cwd(), true, { info() {}, error() {} });
  const env = process.env;
  const url = env.TOKENWISE_TEST_SUPABASE_URL?.trim();
  const key = env.TOKENWISE_TEST_SUPABASE_SECRET_KEY?.trim();
  const mainKey = env.SUPABASE_SECRET_KEY?.trim() || env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const ref = url?.match(/^https:\/\/([a-z0-9]{20})\.supabase\.co\/?$/)?.[1];
  let mainHost;
  try { mainHost = new URL(env.SUPABASE_URL).hostname; } catch { /* fail closed */ }
  if (!ref || !key || !mainKey || key === mainKey || key.startsWith("sb_publishable_") ||
      !/^[a-z0-9]{20}\.supabase\.co$/.test(mainHost ?? "") || mainHost === `${ref}.supabase.co` ||
      !process.argv.includes(`--confirm-isolated-project=${ref}`)) {
    console.error("Distinct test configuration and explicit test project confirmation are required.");
    process.exit(1);
  }
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const root = path.resolve(".next");
  const manifestRoot = path.resolve(".verification");
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  async function cleanupRecords(creationKeys, hash) {
    async function retry(operation) {
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const { error } = await operation(AbortSignal.timeout(30000));
          if (!error) return true;
        } catch { /* A bounded retry is safe for these exact synthetic deletes. */ }
        if (attempt < 2) await sleep(1000 * (attempt + 1));
      }
      return false;
    }
    let ok = true;
    for (const creationKey of creationKeys) {
      if (!await retry((signal) => client.from("reports").delete().eq("creation_key", creationKey).abortSignal(signal))) ok = false;
    }
    if (!await retry((signal) => client.from("rate_limits").delete().eq("scope", "report_creation")
      .eq("ip_hash", hash).abortSignal(signal))) ok = false;
    return ok;
  }
  const cleanupArg = process.argv.find((arg) => arg.startsWith("--cleanup-manifest="));
  if (cleanupArg) {
    const name = cleanupArg.slice("--cleanup-manifest=".length);
    assert(/^report-cleanup-[0-9a-f-]{36}\.json$/.test(name), "Invalid cleanup manifest.");
    const file = path.join(manifestRoot, name);
    const manifest = JSON.parse(readFileSync(file, "utf8"));
    assert(manifest.project === ref && Array.isArray(manifest.keys) && manifest.keys.every((v) => uuid.test(v)) &&
      /^[0-9a-f]{64}$/.test(manifest.ipHash), "Invalid cleanup manifest.");
    if (!await cleanupRecords(manifest.keys, manifest.ipHash)) {
      console.error("Synthetic cleanup failed; manifest retained.");
      process.exit(1);
    }
    unlinkSync(file);
    console.log("Synthetic cleanup completed.");
    process.exit(0);
  }
  const secret = randomBytes(32).toString("hex");
  const ipHash = createHmac("sha256", secret).update("ip:v1:127.0.0.1").digest("hex");
  const keys = new Set();
  mkdirSync(root, { recursive: true });
  mkdirSync(manifestRoot, { recursive: true, mode: 0o700 });
  const manifestName = `report-cleanup-${randomUUID()}.json`;
  const manifestFile = path.join(manifestRoot, manifestName);
  function recordManifest() {
    writeFileSync(manifestFile, JSON.stringify({ project: ref, keys: [...keys], ipHash }), { mode: 0o600 });
  }
  function trackKey(value) {
    if (uuid.test(value) && !keys.has(value)) { keys.add(value); recordManifest(); }
  }
  recordManifest();
  const workspace = path.join(root, `report-verification-${randomUUID()}`);
  await mkdir(workspace, { recursive: true });
  for (const file of ["src", "public", "package.json", "tsconfig.json", "next.config.ts", "next-env.d.ts"]) {
    await cp(path.resolve(file), path.join(workspace, file), { recursive: true });
  }
  await symlink(path.resolve("node_modules"), path.join(workspace, "node_modules"), "junction");
  const childEnv = { ...env, SUPABASE_URL: url, SUPABASE_SECRET_KEY: key,
    RATE_LIMIT_SECRET: secret, RESEND_ENABLED: "false", GEMINI_INTAKE_ENABLED: "false",
    GEMINI_API_KEY: "", NODE_ENV: "development", NEXT_TELEMETRY_DISABLED: "1",
    TW_VERIFY_SERVER: "1", TW_VERIFY_WORKSPACE: workspace };
  delete childEnv.SUPABASE_SERVICE_ROLE_KEY;
  delete childEnv.VERCEL;
  const server = fork(new URL(import.meta.url), ["--serve-isolated"], {
    env: childEnv, windowsHide: true, stdio: ["ignore", "pipe", "pipe", "ipc"],
  });
  let serverFailure = "unknown startup error";
  let serverErrorSeen = false;
  server.stdout.resume();
  server.stderr.on("data", (chunk) => {
    const text = String(chunk);
    if (/error|failed|cannot|EACCES|EPERM/i.test(text)) serverErrorSeen = true;
    const known = ["ERR_MODULE_NOT_FOUND", "ERR_INVALID_ARG_VALUE", "ERR_INVALID_ARG_TYPE", "EACCES", "EPERM",
      "Isolated server configuration required", "SyntaxError", "TypeError", "ReferenceError"];
    serverFailure = known.find((item) => text.includes(item)) ?? serverFailure;
  });
  server.on("exit", (code, signal) => { if (stage !== "cleanup") console.error("Isolated server exited:", code ?? signal); });
  const browsers = [];
  server.on("message", (message) => { if (message.diagnostic) console.error(message.diagnostic); });
  const timeout = () => AbortSignal.timeout(15000);
  async function databaseFailureMode(enabled) {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => { server.off("message", onMessage); reject(new Error("Outage simulation timed out")); }, 10000);
      function onMessage(message) {
        if (message.databaseFailureMode !== enabled) return;
        clearTimeout(timer); server.off("message", onMessage); resolve();
      }
      server.on("message", onMessage);
      server.send({ failDatabase: enabled });
    });
  }
  const input = { providerId: "openai", modelId: "openai:gpt-6.3-astra", monthlyRequests: 10000,
    averageInputTokens: 1000, averageOutputTokens: 500, taskType: "Chat",
    qualityRequirement: "Cheapest that works", repeatedPrefixPercent: 0, batchEligiblePercent: 0 };
  const marker = "Confidential Example Corp private-person@example.com workload-private-123";
  let failed = false;
  let stage = "server startup";
  async function browser() {
    const root = path.resolve(".next");
    const profile = await mkdtemp(path.join(root, "report-e2e-"));
    const chrome = env.CHROME_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
    const process = spawn(chrome, ["--headless=new", "--disable-gpu", "--no-first-run", "--disable-background-networking",
      "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank"],
    { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
    const instance = { process, profile, root, socket: null };
    browsers.push(instance);
    const endpoint = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Browser startup failed")), 15000);
      process.on("error", reject);
      process.on("exit", () => reject(new Error("Browser exited")));
      process.stderr.on("data", (chunk) => {
        const match = String(chunk).match(/DevTools listening on (ws:\/\/[^\s]+)/);
        if (match) { clearTimeout(timer); resolve(match[1]); }
      });
    });
    const host = new URL(endpoint).host;
    const pages = await (await fetch(`http://${host}/json/list`)).json();
    const socket = new WebSocket(pages.find((p) => p.type === "page").webSocketDebuggerUrl);
    instance.socket = socket;
    await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
    let sequence = 0;
    const pending = new Map();
    socket.onmessage = ({ data }) => {
      const message = JSON.parse(data);
      if (message.method === "Runtime.bindingCalled" && message.params.name === "recordReportKey") {
        const value = message.params.payload;
        trackKey(value);
      }
      if (!message.id) return;
      const waiter = pending.get(message.id);
      if (!waiter) return;
      pending.delete(message.id);
      clearTimeout(waiter?.timer);
      if (message.error) waiter.reject(new Error("Browser command failed"));
      else waiter.resolve(message.result);
    };
    function command(method, params = {}) {
      const id = ++sequence;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => { pending.delete(id); reject(new Error(`Browser command timed out: ${method}`)); }, 90000);
        pending.set(id, { resolve, reject, timer });
        socket.send(JSON.stringify({ id, method, params }));
      });
    }
    async function evaluate(expression) {
      const result = await command("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true, userGesture: true });
      if (result.exceptionDetails) throw new Error("Browser evaluation failed");
      return result.result.value;
    }
    async function wait(expression) {
      for (let i = 0; i < 120; i++) { if (await evaluate(expression)) return; await sleep(500); }
      const errors = await evaluate("Array.from(document.querySelectorAll('.field-error,.form-root-error,.submit-error')).map(e=>e.textContent).join(' | ')");
      if (errors) console.error("Calculator validation messages:", errors);
      const diagnostics = await evaluate("({hasReport:!!document.querySelector('.shared-figures'),applicationError:document.body.innerText.includes('Application error'),notFound:document.body.innerText.includes('This page could not be found')})");
      console.error("Browser state:", JSON.stringify(diagnostics));
      throw new Error("Browser condition timed out");
    }
    await command("Page.enable");
    await command("Runtime.enable");
    await command("Runtime.addBinding", { name: "recordReportKey" });
    await command("Page.addScriptToEvaluateOnNewDocument", { source: `
      if (location.pathname === '/calculator' && !localStorage.getItem('tokenwise:calculator-draft')) {
        localStorage.setItem('tokenwise:calculator-draft', ${JSON.stringify(JSON.stringify({ version: 1, workloads: [{ ...input, id: marker }] }))});
      }
      const originalFetch = window.fetch.bind(window);
      window.fetch = (input, init) => {
        if (String(input).includes('/api/reports') && init?.body) {
          window.recordReportKey(JSON.parse(init.body).creationKey);
        }
        return originalFetch(input, init).then(response => {
          if (String(input).includes('/api/reports')) window.__reportStatus = response.status;
          return response;
        });
      };
    ` });
    return { command, evaluate, wait };
  }
  try {
    const ready = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Server startup timed out")), 120000);
      server.on("message", (message) => { clearTimeout(timer); resolve(message); });
      server.on("exit", () => { clearTimeout(timer); reject(new Error("Server failed to start: " + serverFailure)); });
    });
    assert(!ready.startupError, "Server startup: " + ready.startupError);
    const origin = `http://localhost:${ready.port}`;
    console.log("Isolated server ready.");
    stage = "initial API check";
    const probeKey = randomUUID();
    trackKey(probeKey);
    const probe = await fetch(origin + "/api/reports", { method: "POST", headers: {
      "content-type": "application/json", origin,
    }, body: JSON.stringify({ creationKey: probeKey, publish: true, workloads: [input] }), signal: AbortSignal.timeout(90000) });
    assert(probe.ok, `Initial API HTTP ${probe.status}`);
    const probeData = await probe.json();
    console.log("Isolated report API accepted a synthetic publication.");
    stage = "database and rate-limit checks";
    const post = async (body) => fetch(origin + "/api/reports", { method: "POST",
      headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: timeout() });
    const creationKey = randomUUID();
    trackKey(creationKey);
    const body = { creationKey, publish: true, workloads: [input] };
    const concurrent = await Promise.all([post(body), post(body), post(body)]);
    const replies = await Promise.all(concurrent.map((r) => r.json()));
    assert(concurrent.every((r) => r.ok) && replies.every((r) => r.id === replies[0].id) &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(replies[0].id) &&
      replies[0].id !== probeData.id, "UUID or concurrent deduplication failed");
    const malicious = await post({ ...body, email: "private-person@example.com", company: "Example Corp",
      description: marker, workloads: [{ ...input, id: marker, monthlySavings: 999999 }] });
    assert(malicious.status === 400, "Private or financial fields accepted");
    assert((await post({ ...body, workloads: [{ ...input, monthlySavings: 999999 }] })).status === 400,
      "Manipulated savings accepted");
    assert((await fetch(origin + "/reports/invalid-id")).status === 404 &&
      (await fetch(origin + "/reports/" + randomUUID())).status === 404, "Invalid report lookup failed");
    const stored = await client.from("reports").select("*").eq("creation_key", creationKey).single().abortSignal(timeout());
    assert(!stored.error && stored.data && stored.data.report_schema_version === 1 &&
      stored.data.pricing_version === stored.data.optimization_snapshot.pricingVersion &&
      stored.data.monthly_savings === stored.data.optimization_snapshot.totals.monthlySavings,
    "Stored version or financial values mismatch");
    const { createServer } = await import("vite");
    const vite = await createServer({ configFile: false, server: { middlewareMode: true }, appType: "custom" });
    try {
      const { optimizeWorkloads } = await vite.ssrLoadModule("/src/lib/tokenwise/engine/index.ts");
      const expected = optimizeWorkloads([{ ...input, id: marker }]);
      for (const [column, field] of [["current_monthly_cost", "currentMonthlyCost"],
        ["optimized_monthly_cost", "optimizedMonthlyCost"], ["monthly_savings", "monthlySavings"],
        ["annual_savings", "annualSavings"]]) {
        assert(stored.data[column] === expected.totals[field], "Server calculation mismatch");
      }
    } finally { await vite.close(); }
    const publicData = JSON.stringify(stored.data.optimization_snapshot) + JSON.stringify(stored.data.workload_snapshot);
    for (const value of [marker, "private-person@example.com", "Example Corp", "workload-initial", ipHash, creationKey]) {
      assert(!publicData.includes(value), "Private data in snapshot");
    }
    const update = await client.from("reports").update({ pricing_version: "verification-change" })
      .eq("id", stored.data.id).eq("creation_key", creationKey).abortSignal(timeout());
    assert(update.error?.code === "55000", "Immutable report was updated or trigger unavailable");
    await databaseFailureMode(true);
    try {
      assert((await post({ ...body, creationKey: randomUUID() })).status === 503, "Database outage did not fail closed");
    } finally { await databaseFailureMode(false); }
    stage = "first browser startup";
    const first = await browser();
    stage = "calculator and publication";
    await first.command("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    await first.command("Page.navigate", { url: origin + "/calculator" });
    console.log("Calculator navigation requested.");
    await first.wait("!!document.querySelector('#calculator-workloads button[type=submit]:not(:disabled)')");
    console.log("Calculator loaded.");
    stage = "calculator submission";
    await first.evaluate(`(async () => {
      const set = (name, value) => {
        const el = document.querySelector('[name="workloads.0.' + name + '"]');
        const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
        el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', {bubbles:true}));
        el.dispatchEvent(new Event('change', {bubbles:true}));
      };
      set('providerId','openai'); await new Promise(r=>setTimeout(r,100));
      set('modelId','openai:gpt-6.3-astra'); set('taskType','Chat'); set('qualityRequirement','Cheapest that works');
      set('monthlyRequests','10000'); set('averageInputTokens','1000'); set('averageOutputTokens','500');
      document.querySelector('#calculator-workloads').requestSubmit();
    })()`);
    await first.wait("!!document.querySelector('.share-report button')");
    console.log("Calculation completed.");
    stage = "publication confirmation";
    const layout = "({width:document.documentElement.clientWidth,scrollWidth:document.documentElement.scrollWidth})";
    const desktop = await first.evaluate(layout);
    const figures = await first.evaluate("Array.from(document.querySelectorAll('.financial-overview dd')).slice(0,4).map(e=>e.textContent)");
    const priorKeys = keys.size;
    await first.evaluate("document.querySelector('.share-report button').click()");
    await first.wait("document.body.innerText.includes('Anyone with the link can view them')");
    assert(keys.size === priorKeys, "Publication occurred before confirmation");
    stage = "publication request";
    await first.evaluate("document.querySelector('.share-report button').click()");
    await first.wait("!!document.querySelector('.share-link input') || !!window.__reportStatus && window.__reportStatus >= 400");
    const reportStatus = await first.evaluate("window.__reportStatus");
    assert(reportStatus === 201 || reportStatus === 200, `Publication HTTP ${reportStatus}`);
    stage = "clipboard";
    await first.command("Browser.grantPermissions", { origin, permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"] });
    await first.command("Page.bringToFront");
    await first.evaluate("document.querySelector('.share-link button').click()");
    await first.wait("document.body.innerText.includes('Report link copied.')");
    const link = await first.evaluate("navigator.clipboard.readText()");
    console.log("Publication and copy completed.");
    assert(typeof link === "string" && link.startsWith(origin + "/reports/"), "Copied link invalid");
    await first.command("Emulation.setDeviceMetricsOverride", { width: 375, height: 812, deviceScaleFactor: 1, mobile: false });
    const mobile = await first.evaluate(layout);
    assert(desktop.width === desktop.scrollWidth && mobile.width === mobile.scrollWidth, "Dashboard overflow");
    stage = "separate browser and historical report";
    const second = await browser();
    await second.command("Page.navigate", { url: link });
    await second.wait("!!document.querySelector('.shared-figures')");
    assert(await second.evaluate("localStorage.length === 0"), "Second session has existing storage");
    const publicFigures = await second.evaluate("Array.from(document.querySelector('.shared-figures').querySelectorAll('dd')).slice(0,4).map(e=>e.textContent)");
    // Dashboard shows annual savings before monthly savings.
    const orderedFigures = [figures[0], figures[1], figures[3], figures[2]];
    assert(JSON.stringify(orderedFigures) === JSON.stringify(publicFigures), "Displayed figures differ");
    const pageText = await second.evaluate("document.body.innerText");
    assert(!pageText.includes(marker) && !pageText.includes("workload-initial"), "Private data visible");
    await second.command("Emulation.setDeviceMetricsOverride", { width: 375, height: 812, deviceScaleFactor: 1, mobile: false });
    const publicMobile = await second.evaluate(layout);
    assert(publicMobile.width === publicMobile.scrollWidth, "Public page overflow");
    await first.evaluate(`(() => {
      const el = document.querySelector('[name="workloads.0.monthlyRequests"]');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'20000');
      el.dispatchEvent(new Event('input',{bubbles:true})); el.dispatchEvent(new Event('change',{bubbles:true}));
    })()`);
    await first.wait("!document.querySelector('.share-report') && !!document.querySelector('.results-stale-notice')");
    await second.command("Page.reload");
    await second.wait("!!document.querySelector('.shared-figures')");
    const unchanged = await second.evaluate("Array.from(document.querySelector('.shared-figures').querySelectorAll('dd')).slice(0,4).map(e=>e.textContent)");
    assert(JSON.stringify(unchanged) === JSON.stringify(orderedFigures), "Published snapshot changed");

    // Reuse the same key to consume capacity without creating extra records.
    let blocked = false;
    for (let i = 0; i < 12; i++) {
      const response = await post(body);
      if (response.status === 429) {
        assert(Number(response.headers.get("retry-after")) > 0, "Missing retry delay");
        blocked = true; break;
      }
      assert(response.ok, "Rate limit request failed");
    }
    assert(blocked, "Persistent limit was not reached");
    console.log("Passed: isolated publication, UUIDs, deduplication, privacy rejection, immutable storage, versions, retrieval and persistent limiting.");
    console.log("Passed: separate browser sessions, copied link, matching figures, desktop/mobile layout and stale-link invalidation.");
    console.log("Passed: simulated database outage fails closed. Client-role grants require SQL checks.");
  } catch (error) {
    failed = true;
    const safe = error instanceof Error && /^[A-Za-z0-9 .:_-]{1,90}$/.test(error.message) ? error.message : "unexpected failure";
    console.error(`Report verification failed during ${stage}: ${safe}.`);
    const code = error?.cause?.code ?? error?.code;
    if (typeof code === "string" && /^[A-Z_0-9]{1,50}$/.test(code)) console.error("Transport code:", code);
    if (serverErrorSeen) console.error("The isolated Next server reported an error.");
  } finally {
    stage = "cleanup";
    server.kill();
    for (const item of browsers) {
      item.socket?.close(); item.process.kill();
      await Promise.race([new Promise((resolve) => item.process.exitCode !== null || item.process.signalCode !== null ?
        resolve() : item.process.once("close", resolve)), sleep(5000)]);
      if (path.dirname(item.profile) === item.root && path.basename(item.profile).startsWith("report-e2e-")) {
        await rm(item.profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 250 });
      }
    }
    if (await cleanupRecords(keys, ipHash)) unlinkSync(manifestFile);
    else {
      failed = true;
      console.error(`Synthetic cleanup incomplete. Retained .verification/${manifestName} for exact-key cleanup.`);
    }
    await Promise.race([new Promise((resolve) => server.exitCode !== null || server.signalCode !== null ?
      resolve() : server.once("close", resolve)), sleep(5000)]);
    if (path.dirname(workspace) === root && path.basename(workspace).startsWith("report-verification-")) {
      await unlink(path.join(workspace, "node_modules")).catch(() => {});
      await rm(workspace, { recursive: true, force: true, maxRetries: 10, retryDelay: 250 });
    }
  }
  if (failed) process.exitCode = 1;
}

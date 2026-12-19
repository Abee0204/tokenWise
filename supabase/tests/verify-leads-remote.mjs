import { randomBytes, randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import nextEnv from "@next/env";
import { createClient } from "@supabase/supabase-js";
import { createServer } from "vite";

// Opt-in integration test. Never uses the application project for requests.
nextEnv.loadEnvConfig(process.cwd(), true, { info() {}, error() {} });
const env = process.env;
const url = env.TOKENWISE_TEST_SUPABASE_URL?.trim();
const key = env.TOKENWISE_TEST_SUPABASE_SECRET_KEY?.trim();
const appKey = env.SUPABASE_SECRET_KEY?.trim() || env.SUPABASE_SERVICE_ROLE_KEY?.trim();
const ref = url?.match(/^https:\/\/([a-z0-9]{20})\.supabase\.co\/?$/)?.[1];
let appHost;
try { appHost = new URL(env.SUPABASE_URL).hostname; } catch { /* fail closed */ }
if (!ref || !key || key.startsWith("sb_publishable_") || !appKey ||
    !/^[a-z0-9]{20}\.supabase\.co$/.test(appHost ?? "") ||
    appHost === `${ref}.supabase.co` || key === appKey ||
    !process.argv.includes(`--confirm-isolated-project=${ref}`)) {
  console.error("Distinct test and application configurations and explicit test project confirmation are required.");
  process.exit(1);
}

// Set process-local configuration before loading the real server modules.
env.SUPABASE_URL = url;
env.SUPABASE_SECRET_KEY = key;
delete env.SUPABASE_SERVICE_ROLE_KEY;
env.RATE_LIMIT_SECRET = randomBytes(32).toString("hex");
env.VERCEL = "1";
env.RESEND_ENABLED = "false"; // Verification must never send email.
const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
const run = randomUUID();
const ids = new Map();
const hashes = new Set();
const ipPrefix = randomBytes(10).toString("hex").match(/.{4}/g).join(":");
const secret = env.RATE_LIMIT_SECRET;
const ip = (n) => `2001:db8:${ipPrefix}:${n.toString(16)}`;
// Canonical IPv6 representation is used by the production hashing function.
const timeout = () => AbortSignal.timeout(15000);
const assert = (condition, message) => { if (!condition) throw new Error(message); };
const base = {
  id: "synthetic", providerId: "openai", modelId: "openai:gpt-6.3-astra",
  monthlyRequests: 10000, averageInputTokens: 1000, averageOutputTokens: 500,
  taskType: "Chat", qualityRequirement: "Cheapest that works",
  repeatedPrefixPercent: 0, batchEligiblePercent: 0,
};
function payload(name, intent = "save-report", requests = 10000) {
  const id = randomUUID();
  const email = `tw-verify-${run}-${name}@example.com`;
  ids.set(id, email);
  return { submissionId: id, email, intent, consent: true,
    workloads: [{ ...base, monthlyRequests: requests }] };
}
function request(body, identity) {
  return new Request("http://localhost/api/leads", {
    method: "POST", headers: { "content-type": "application/json", "x-vercel-forwarded-for": identity },
    body: JSON.stringify(body),
  });
}
let server;
let failed = false;
let stage = "module loading";
try {
  server = await createServer({
    configFile: false, logLevel: "silent", appType: "custom",
    server: { middlewareMode: true, hmr: false, watch: null },
    resolve: { alias: [{ find: /^server-only$/, replacement: fileURLToPath(new URL("../../node_modules/server-only/empty.js", import.meta.url)) }] },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  const { createLeadHandler } = await server.ssrLoadModule("/src/lib/tokenwise/leads/handler.ts");
  const { hashIp, normalizeIp } = await server.ssrLoadModule("/src/lib/security/rate-limit.ts");
  if (process.argv.includes("--check-loader")) {
    console.log("Server modules loaded successfully.");
  } else {
  stage = "report submission";
  const handler = createLeadHandler();
  function identity(n) {
    const address = ip(n);
    const normalized = normalizeIp(address);
    const hash = hashIp(address, secret);
    assert(normalized && hash, "Synthetic identity could not be generated.");
    hashes.add(hash);
    return address;
  }
  async function send(body, n) { return handler(request(body, identity(n))); }
  async function row(body) {
    const { data, error } = await client.from("leads").select("*").eq("id", body.submissionId)
      .eq("email", body.email).single().abortSignal(timeout());
    assert(!error && data, "Synthetic lead read failed.");
    return data;
  }
  const report = { ...payload("report"), company: " Synthetic Co ", role: " Analyst ", spendBand: "100-999" };
  let response = await send(report, 1);
  assert(response.status === 200 && JSON.stringify(await response.json()) === '{"ok":true,"status":"saved","emailStatus":"pending"}',
    "Report submission failed.");
  const stored = await row(report);
  assert(stored.company === "Synthetic Co" && stored.role === "Analyst" &&
    stored.monthly_ai_spend_band === "100-999" && stored.intent === "save-report" &&
    stored.email_delivery_status === "pending" &&
    stored.report_snapshot?.result?.totals?.monthlySavings > 50 &&
    stored.report_snapshot?.result?.totals?.monthlySavings <= 1000, "Report snapshot or contact fields incorrect.");
  assert((await send({ ...report, email: "invalid" }, 1)).status === 400, "Invalid email accepted.");
  assert((await send({ ...report, monthlySavings: 999999 }, 1)).status === 400, "Client savings accepted.");
  assert((await send({ ...report, intent: "consultation" }, 1)).status === 400, "Manipulated intent accepted.");

  const consultation = payload("consult", "consultation", 100000);
  const drop = payload("drop", "price-drop", 1);
  for (const [body, n] of [[consultation, 2], [drop, 3]]) {
    response = await send(body, n);
    assert(response.status === 200 && JSON.stringify(await response.json()) === '{"ok":true,"status":"saved"}',
      "Interest submission failed.");
    const record = await row(body);
    assert(record.intent === body.intent && record.report_snapshot === null &&
      record.email_delivery_status === "not_requested" && record.company === null, "Interest record incorrect.");
  }
  const duplicate = payload("duplicate");
  const concurrent = await Promise.all([send(duplicate, 4), send(duplicate, 4)]);
  assert(concurrent.every((r) => r.status === 200), "Concurrent duplicate failed.");
  assert((await send({ ...duplicate, email: `tw-verify-${run}-conflict@example.com` }, 4)).status === 409,
    "Conflicting duplicate accepted.");
  const { count, error } = await client.from("leads").select("id", { count: "exact", head: true })
    .eq("id", duplicate.submissionId).abortSignal(timeout());
  assert(!error && count === 1, "Duplicate produced extra records.");
  response = await send(payload("blocked"), 4);
  assert(response.status === 429 && Number(response.headers.get("Retry-After")) > 0, "Rate limit failed.");

  let invoked = false;
  const unavailable = createLeadHandler(async () => null, async () => { invoked = true; return "saved"; });
  assert((await unavailable(request(payload("unavailable"), identity(5)))).status === 503 && !invoked,
    "Database failure did not fail closed.");
  console.log("Passed: insertion, validation, intents, computed private snapshot, concurrent idempotency, rate limiting and fail-closed handler.");
  console.log("Database-outage behavior was injected; role privileges require SQL verification.");
  }
} catch (error) {
  failed = true;
  // Only our own fixed assertion messages may be printed.
  const safe = error instanceof Error && /^(Report submission failed|Report snapshot or contact fields incorrect|Invalid email accepted|Client savings accepted|Manipulated intent accepted|Interest submission failed|Interest record incorrect|Concurrent duplicate failed|Conflicting duplicate accepted|Duplicate produced extra records|Rate limit failed|Database failure did not fail closed|Synthetic identity could not be generated|Synthetic lead read failed)\.$/.test(error.message);
  if (stage === "module loading" && process.argv.includes("--check-loader")) {
    console.error("Module loader failed:", error instanceof Error ? error.message.split("\n")[0] : "unknown error");
  } else {
    console.error(safe ? error.message : `Verification failed during ${stage}. Check configuration and connectivity locally.`);
  }
} finally {
  // Delete only exact UUID/email pairs created by this run, and its random HMAC buckets.
  for (const [id, email] of ids) {
    const { error } = await client.from("leads").delete().eq("id", id).eq("email", email).abortSignal(timeout());
    if (error) { failed = true; console.error("Synthetic lead cleanup failed."); }
  }
  for (const hash of hashes) {
    const { error } = await client.from("rate_limits").delete().eq("scope", "lead_capture")
      .eq("ip_hash", hash).abortSignal(timeout());
    if (error) { failed = true; console.error("Synthetic rate-limit cleanup failed."); }
  }
  await server?.close();
}
if (failed) process.exitCode = 1;

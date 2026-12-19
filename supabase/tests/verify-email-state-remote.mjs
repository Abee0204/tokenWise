import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import nextEnv from "@next/env";
import { createClient } from "@supabase/supabase-js";
import { createServer } from "vite";

nextEnv.loadEnvConfig(process.cwd(), true, { info() {}, error() {} });
const env = process.env;
const url = env.TOKENWISE_TEST_SUPABASE_URL?.trim();
const key = env.TOKENWISE_TEST_SUPABASE_SECRET_KEY?.trim();
const mainKey = env.SUPABASE_SECRET_KEY?.trim() || env.SUPABASE_SERVICE_ROLE_KEY?.trim();
const ref = url?.match(/^https:\/\/([a-z0-9]{20})\.supabase\.co\/?$/)?.[1];
let mainHost;
try { mainHost = new URL(env.SUPABASE_URL).hostname; } catch { /* fail closed */ }
if (!ref || !key || key.startsWith("sb_publishable_") || !mainKey ||
    !/^[a-z0-9]{20}\.supabase\.co$/.test(mainHost ?? "") ||
    mainHost === `${ref}.supabase.co` || key === mainKey ||
    !process.argv.includes(`--confirm-isolated-project=${ref}`)) {
  console.error("Distinct test and application projects and explicit test reference confirmation are required.");
  process.exit(1);
}
env.SUPABASE_URL = url;
env.SUPABASE_SECRET_KEY = key;
delete env.SUPABASE_SERVICE_ROLE_KEY;
env.RESEND_ENABLED = "false";
// Defense in depth: no provider calls are permitted by this verifier.
const fetchOriginal = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const address = String(input instanceof Request ? input.url : input);
  if (!address.startsWith(`${url.replace(/\/$/, "")}/`)) throw new Error("External request blocked");
  return fetchOriginal(input, init);
};
const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const fixtures = new Map();
const timeout = () => AbortSignal.timeout(15000);
const assert = (condition, message) => { if (!condition) throw new Error(message); };
const fixture = (label, intent = "save-report") => {
  const id = randomUUID();
  const email = `tw-email-check-${id}@example.com`;
  fixtures.set(id, email);
  return { submissionId: id, email, intent, consent: true, workloads: [{
    id: label, providerId: "openai", modelId: "openai:gpt-6.3-astra",
    monthlyRequests: intent === "price-drop" ? 1 : 10000, averageInputTokens: 1000,
    averageOutputTokens: 500, taskType: "Chat", qualityRequirement: "Cheapest that works",
    repeatedPrefixPercent: 0, batchEligiblePercent: 0,
  }] };
};
const request = (body) => new Request("http://localhost/api/leads", {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
});
async function row(body) {
  const { data, error } = await client.from("leads").select("*")
    .eq("id", body.submissionId).eq("email", body.email).single().abortSignal(timeout());
  assert(!error && data, "Synthetic lead read failed.");
  return data;
}
let server;
let failed = false;
try {
  server = await createServer({
    configFile: false, logLevel: "silent", appType: "custom",
    server: { middlewareMode: true, hmr: false, watch: null },
    resolve: { alias: [{ find: /^server-only$/, replacement: fileURLToPath(new URL("../../node_modules/server-only/empty.js", import.meta.url)) }] },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  const { createLeadHandler } = await server.ssrLoadModule("/src/lib/tokenwise/leads/handler.ts");
  const { createReportDelivery, emailDeliveryStore } = await server.ssrLoadModule("/src/lib/tokenwise/email/delivery.ts");
  const { optimizeWorkloads } = await server.ssrLoadModule("/src/lib/tokenwise/engine/index.ts");
  const config = { RESEND_ENABLED: "true", RESEND_API_KEY: "re_mock", RESEND_FROM_EMAIL: "reports@example.com" };
  const allowed = async () => ({ allowed: true, remaining: 2, resetAt: "2099-01-01T00:00:00Z", retryAfterSeconds: 3600 });
  let calls = 0;
  const providerId = randomUUID();
  let captured;
  const accepted = async (_config, email) => {
    calls++;
    captured = email;
    await new Promise((resolve) => setTimeout(resolve, 150));
    return { data: { id: providerId }, error: null };
  };
  const handler = createLeadHandler(allowed, undefined, createReportDelivery(emailDeliveryStore, accepted, config));
  const report = fixture("report");
  const responses = await Promise.all(Array.from({ length: 5 }, () => handler(request(report))));
  assert(responses.every((r) => r.status === 200) && calls === 1, "Concurrent claim failed.");
  const saved = await row(report);
  const totals = optimizeWorkloads(report.workloads).totals;
  assert(saved.email_delivery_status === "accepted" && saved.resend_message_id === providerId &&
    saved.email_attempted_at && saved.report_snapshot.result.totals.monthlySavings === totals.monthlySavings &&
    captured.text.includes("Estimated monthly savings: " + new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(totals.monthlySavings)),
    "Acceptance or financial snapshot mismatch.");
  assert((await handler(request(report))).status === 200 && calls === 1, "Accepted message was sent again.");
  assert((await handler(request({ ...report, consent: false }))).status === 400 && calls === 1, "Consent was bypassed.");

  for (const outcome of ["failed", "uncertain"]) {
    let attempts = 0;
    const send = async () => {
      attempts++;
      if (outcome === "uncertain") throw new Error("simulated timeout");
      return { data: null, error: { statusCode: 403 } };
    };
    const failing = createLeadHandler(allowed, undefined, createReportDelivery(emailDeliveryStore, send, config));
    const body = fixture(outcome);
    const result = await failing(request(body));
    assert(result.status === 200 && (await result.json()).emailStatus === outcome, "Failure response incorrect.");
    assert((await row(body)).email_delivery_status === outcome, "Failure lead not preserved.");
    await failing(request(body));
    assert(attempts === 1, "Ambiguous or failed send was retried.");
  }

  const stranded = fixture("update-failure");
  let updateCalls = 0;
  const brokenStore = { ...emailDeliveryStore, finish: async () => { throw new Error("simulated update failure"); } };
  const interrupted = createLeadHandler(allowed, undefined, createReportDelivery(brokenStore, async () => {
    updateCalls++;
    return { data: { id: randomUUID() }, error: null };
  }, config));
  // Suppress the expected UUID-only operational log in this synthetic test.
  const originalError = console.error;
  let interruptedResponse;
  try { console.error = () => {}; interruptedResponse = await interrupted(request(stranded)); }
  finally { console.error = originalError; }
  assert((await interruptedResponse.json()).emailStatus === "uncertain" &&
    (await row(stranded)).email_delivery_status === "sending", "Unrecorded acceptance not held.");
  await interrupted(request(stranded));
  assert(updateCalls === 1, "Stranded message was resent.");
  const recovered = await client.from("leads").update({ email_delivery_status: "uncertain" })
    .eq("id", stranded.submissionId).eq("email", stranded.email).eq("email_delivery_status", "sending")
    .select("id").abortSignal(timeout());
  assert(!recovered.error && recovered.data?.length === 1 && (await row(stranded)).email_delivery_status === "uncertain",
    "Synthetic recovery failed.");

  const nonReport = fixture("non-report", "price-drop");
  assert((await handler(request(nonReport))).status === 200 && calls === 1, "Non-report triggered email.");
  const invalid = await client.from("leads").update({ email_delivery_status: "accepted" })
    .eq("id", nonReport.submissionId).eq("email", nonReport.email).abortSignal(timeout());
  assert(invalid.error, "Invalid non-report state accepted.");
  const noId = fixture("missing-id");
  const pending = await client.from("leads").insert({
    id: noId.submissionId, email: noId.email, intent: "save-report", email_delivery_status: "pending",
  }).abortSignal(timeout());
  assert(!pending.error, "Synthetic pending insert failed.");
  const invalidId = await client.from("leads").update({ email_delivery_status: "accepted" })
    .eq("id", noId.submissionId).eq("email", noId.email).abortSignal(timeout());
  assert(invalidId.error, "Acceptance without message ID was allowed.");
  console.log("Passed: atomic claims, concurrent deduplication, acceptance ID, failure, uncertainty, recovery and state constraints.");
  console.log("Provider calls were mocked. Client-role privileges require separate SQL verification.");
} catch {
  failed = true;
  console.error("Isolated email verification failed. Check migration and configuration locally.");
} finally {
  for (const [id, email] of fixtures) {
    const { error } = await client.from("leads").delete().eq("id", id).eq("email", email).abortSignal(timeout());
    if (error) { failed = true; console.error("Synthetic lead cleanup failed."); }
  }
  await server?.close();
  globalThis.fetch = fetchOriginal;
}
if (failed) process.exitCode = 1;

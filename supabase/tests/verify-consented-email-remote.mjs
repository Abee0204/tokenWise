import { randomBytes, randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import nextEnv from "@next/env";
import { createClient } from "@supabase/supabase-js";
import { createServer } from "vite";

nextEnv.loadEnvConfig(process.cwd(), true, { info() {}, error() {} });
const env = process.env;
const url = env.TOKENWISE_TEST_SUPABASE_URL?.trim();
const key = env.TOKENWISE_TEST_SUPABASE_SECRET_KEY?.trim();
const mainKey = env.SUPABASE_SECRET_KEY?.trim() || env.SUPABASE_SERVICE_ROLE_KEY?.trim();
const ref = url?.match(/^https:\/\/([a-z0-9]{20})\.supabase\.co\/?$/)?.[1];
const mainRef = env.SUPABASE_URL?.trim().match(/^https:\/\/([a-z0-9]{20})\.supabase\.co\/?$/)?.[1];
if (!ref || !mainRef || ref === mainRef || !key || !mainKey || key === mainKey ||
    key.startsWith("sb_publishable_") || !process.argv.includes(`--confirm-isolated-project=${ref}`)) {
  console.error("Distinct test and main configurations and explicit test reference confirmation are required.");
  process.exit(1);
}

// Only this process is redirected. No provider or other external requests are permitted.
env.SUPABASE_URL = url;
env.SUPABASE_SECRET_KEY = key;
delete env.SUPABASE_SERVICE_ROLE_KEY;
env.RESEND_ENABLED = "false";
env.GEMINI_INTAKE_ENABLED = "false";
env.TOKENWISE_PUBLIC_URL = "https://tokenwise.example";
env.RATE_LIMIT_SECRET = randomBytes(32).toString("hex");
env.VERCEL = "1";
const origin = new URL(url).origin;
const originalFetch = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const target = new URL(input instanceof Request ? input.url : String(input));
  if (target.origin !== origin) throw new Error("External request blocked");
  return originalFetch(input, init);
};
const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const run = randomUUID();
const prefix = randomBytes(8).toString("hex").match(/.{4}/g).join(":");
const leads = new Map();
const reports = new Set();
const buckets = new Set();
const expectedSnapshots = new Map();
const startedAt = Date.now();
const manifestDir = path.resolve(".verification");
mkdirSync(manifestDir, { recursive: true });
const manifestPath = path.join(manifestDir, `consented-email-${run}.json`);
let cleanupComplete = false;
function record() {
  writeFileSync(manifestPath, JSON.stringify({ run, testProject: ref, cleanupComplete,
    leads: [...leads].map(([id, email]) => ({ id, email })),
    reports: [...reports], rateHashes: [...buckets] }, null, 2));
}
function recordReport(id) { reports.add(id); record(); }
record();
const marker = `rollback-${run}`;
let rollbackSnapshot;
const timeout = () => AbortSignal.timeout(15000);
class VerificationError extends Error {}
const check = (condition, message) => { if (!condition) throw new VerificationError(message); };
const results = [];
const pass = (name) => results.push(`PASS ${name}`);
let server, failed = false, stage = "initialization";
const workload = {
  id: `private-${run}`, providerId: "openai", modelId: "openai:gpt-6.3-astra",
  monthlyRequests: 10000, averageInputTokens: 1000, averageOutputTokens: 500,
  taskType: "Chat", qualityRequirement: "Cheapest that works", repeatedPrefixPercent: 0, batchEligiblePercent: 0,
};
function fixture(label) {
  const id = randomUUID(), email = `tw-consent-${id}@example.com`;
  leads.set(id, email);
  record();
  return { submissionId: id, email, company: `Private Co ${label}`, role: "Private Role",
    intent: "save-report", consent: true, workloads: [workload] };
}
function request(body, ip) {
  return new Request("http://localhost/api/leads", { method: "POST", headers: {
    "content-type": "application/json", "x-vercel-forwarded-for": ip,
  }, body: JSON.stringify(body) });
}
async function lead(body) {
  const { data, error } = await client.from("leads").select("*").eq("id", body.submissionId)
    .eq("email", body.email).single().abortSignal(timeout());
  check(!error && data, "Synthetic lead read failed");
  if (data.report_id) await verifyReportOwnership(data.report_id, body.submissionId);
  return data;
}
async function verifyReportOwnership(id, leadId) {
  if (reports.has(id)) return;
  const { data, error } = await client.from("reports").select("id,created_at,creation_key,optimization_snapshot")
    .eq("id", id).single().abortSignal(timeout());
  if (error || !data || data.creation_key !== null || !expectedSnapshots.has(leadId) ||
      !Number.isFinite(Date.parse(data.created_at)) || Date.parse(data.created_at) < startedAt - 60000 ||
      !isDeepStrictEqual(data.optimization_snapshot, expectedSnapshots.get(leadId))) {
    throw new Error("Unverified report association");
  }
  recordReport(id);
}
async function report(id) {
  const { data, error } = await client.from("reports").select("*").eq("id", id).single().abortSignal(timeout());
  check(!error && data, "Synthetic report read failed");
  return data;
}
try {
  server = await createServer({ configFile: false, logLevel: "silent", appType: "custom",
    server: { middlewareMode: true, hmr: false, watch: null },
    resolve: { alias: [{ find: /^server-only$/, replacement: fileURLToPath(new URL("../../node_modules/server-only/empty.js", import.meta.url)) }] },
    optimizeDeps: { noDiscovery: true, include: [] } });
  const load = (path) => server.ssrLoadModule(path);
  const { createLeadHandler } = await load("/src/lib/tokenwise/leads/handler.ts");
  const { createReportDelivery, emailDeliveryStore } = await load("/src/lib/tokenwise/email/delivery.ts");
  const { publishForLead } = await load("/src/lib/tokenwise/reports/lead-publication.ts");
  const { optimizeWorkloads } = await load("/src/lib/tokenwise/engine/index.ts");
  const { makePublicSnapshot, publicWorkload } = await load("/src/lib/tokenwise/reports/snapshot.ts");
  const { consumeRateLimit, hashIp } = await load("/src/lib/security/rate-limit.ts");
  let sequence = 0, publications = 0;
  const publishedIds = new Map();
  const ipFor = (n) => `2001:db8:${prefix}::${n.toString(16)}`;
  function ip(n) {
    const address = ipFor(n);
    const hash = hashIp(address, env.RATE_LIMIT_SECRET);
    check(hash, "Synthetic identity failed");
    buckets.add(hash);
    record();
    return address;
  }
  // Give each lead request its own bucket while preserving the report bucket under test.
  const leadLimit = (_request, scope) => consumeRateLimit(request({}, ip(1000 + ++sequence)), scope);
  const sent = new Map();
  const send = async (_config, message) => {
    const previous = sent.get(message.to);
    sent.set(message.to, { count: (previous?.count ?? 0) + 1, message });
    return { data: { id: randomUUID() }, error: null };
  };
  const deliver = createReportDelivery(emailDeliveryStore, send, {
    RESEND_ENABLED: "true", RESEND_API_KEY: "re_mock", RESEND_FROM_EMAIL: "reports@example.com",
  });
  const publish = async (...args) => {
    publications++;
    expectedSnapshots.set(args[1], makePublicSnapshot(args[2]));
    const outcome = await publishForLead(...args);
    if (outcome.kind === "published") {
      const ids = publishedIds.get(args[1]) ?? new Set();
      ids.add(outcome.url);
      publishedIds.set(args[1], ids);
    }
    return outcome;
  };
  const handler = createLeadHandler(leadLimit, undefined, deliver, publish, env);
  const submit = (body, address) => handler(request(body, address));
  const shared = ip(1);

  stage = "schema availability";
  const schema = await client.from("leads").select("publication_consent,report_id").limit(0).abortSignal(timeout());
  check(!schema.error, "Publication schema unavailable");
  pass("publication schema");

  stage = "standalone email";
  const standalone = fixture("standalone");
  check((await submit(standalone, shared)).status === 200, "Standalone submission failed");
  const standaloneRow = await lead(standalone);
  check(!standaloneRow.publication_consent && !standaloneRow.report_id && publications === 0 &&
    sent.get(standalone.email)?.count === 1 && !sent.get(standalone.email).message.text.includes("/reports/"),
    "Standalone publication or email mismatch");
  pass("standalone email without publication");

  stage = "concurrent publication";
  const consented = { ...fixture("consented"), publishReport: true };
  const responses = await Promise.all(Array.from({ length: 4 }, () => submit(consented, shared)));
  check(responses.every((r) => r.status === 200), "Concurrent submission failed");
  const stored = await lead(consented);
  check(stored.publication_consent && stored.report_id && stored.email_delivery_status === "accepted" &&
    stored.resend_message_id && sent.get(consented.email)?.count === 1 &&
    publishedIds.get(consented.submissionId)?.size === 1 &&
    publishedIds.get(consented.submissionId)?.has(`${env.TOKENWISE_PUBLIC_URL}/reports/${stored.report_id}`),
    "Association or claim mismatch");
  const publicRow = await report(stored.report_id);
  const calculated = optimizeWorkloads([{ ...workload, id: "workload-1" }]);
  const snapshot = makePublicSnapshot(calculated);
  const message = sent.get(consented.email).message;
  const link = `${env.TOKENWISE_PUBLIC_URL}/reports/${stored.report_id}`;
  check(JSON.stringify(publicRow.optimization_snapshot) === JSON.stringify(snapshot) ||
    isDeepStrictEqual(publicRow.optimization_snapshot, snapshot), "Public snapshot mismatch");
  check(isDeepStrictEqual(stored.report_snapshot.result.totals, calculated.totals) &&
    publicRow.pricing_version === calculated.pricingVersion && publicRow.monthly_savings === calculated.totals.monthlySavings &&
    message.html.includes(`href="${link}"`) && message.text.includes(link), "Financial or link mismatch");
  const exposed = JSON.stringify(publicRow.optimization_snapshot) + JSON.stringify(publicRow.workload_snapshot);
  check(![consented.email, consented.company, consented.role, workload.id, consented.submissionId].some((s) => exposed.includes(s)),
    "Public snapshot exposed private data");
  check((await submit(consented, shared)).status === 200 && sent.get(consented.email)?.count === 1, "Email repeated");
  pass("atomic publication RPC, concurrent claims, financial consistency, privacy and trusted links");

  stage = "immutability and mismatch";
  const immutable = await client.from("reports").update({ pricing_version: "changed" }).eq("id", stored.report_id).abortSignal(timeout());
  check(immutable.error, "Published report was mutable");
  const badSnapshot = structuredClone(snapshot);
  badSnapshot.totals.monthlySavings += 1;
  const mismatch = await client.rpc("publish_lead_report", { p_lead_id: consented.submissionId,
    p_workloads: [publicWorkload(workload)], p_snapshot: badSnapshot, p_allow_create: false }).abortSignal(timeout());
  const noConsent = await client.rpc("publish_lead_report", { p_lead_id: standalone.submissionId,
    p_workloads: [publicWorkload(workload)], p_snapshot: snapshot, p_allow_create: true }).abortSignal(timeout());
  check(mismatch.error && noConsent.error, "Mismatched or unconsented RPC accepted");
  for (const patch of [{ reportId: stored.report_id }, { reportUrl: link }, { monthlySavings: 999999 }]) {
    check((await submit({ ...consented, ...patch }, shared)).status === 400, "Manipulated request accepted");
  }
  const other = { ...fixture("other"), publishReport: true,
    workloads: [{ ...workload, monthlyRequests: 8000 }] };
  check((await submit(other, ip(3))).status === 200, "Second synthetic report failed");
  const otherRow = await lead(other);
  const swapped = await client.from("leads").update({ report_id: otherRow.report_id })
    .eq("id", consented.submissionId).eq("email", consented.email).eq("report_id", stored.report_id)
    .select("id").abortSignal(timeout());
  check(!swapped.error && swapped.data?.length === 1, "Synthetic association setup failed");
  try {
    const wrongAssociation = await client.rpc("publish_lead_report", { p_lead_id: consented.submissionId,
      p_workloads: [publicWorkload(workload)], p_snapshot: snapshot, p_allow_create: false }).abortSignal(timeout());
    check(wrongAssociation.error, "Mismatched association accepted");
  } finally {
    const restored = await client.from("leads").update({ report_id: stored.report_id })
      .eq("id", consented.submissionId).eq("email", consented.email).eq("report_id", otherRow.report_id)
      .select("id").abortSignal(timeout());
    check(!restored.error && restored.data?.length === 1, "Synthetic association restoration failed");
  }
  pass("immutability and mismatched or manipulated data rejection");

  stage = "report rate limit";
  const rateIp = ip(2);
  for (let i = 0; i < 11; i++) {
    const body = { ...fixture(`rate-${i}`), publishReport: true };
    const response = await submit(body, rateIp);
    if (i < 10) {
      check(response.status === 200, `Report allowance failed at item ${i + 1} with HTTP ${response.status}`);
      await lead(body);
    } else {
      check(response.status === 429 && Number(response.headers.get("Retry-After")) > 0, "Report limit failed");
      check(!(await lead(body)).report_id && !sent.has(body.email), "Blocked report was published or sent");
    }
  }
  pass("persistent report publication limit");

  stage = "transaction rollback";
  const rollback = fixture("rollback");
  const badResult = structuredClone(calculated);
  badResult.pricingVersion = marker;
  badResult.totals.currentMonthlyCost = -1;
  const badPublic = structuredClone(snapshot);
  badPublic.pricingVersion = marker;
  badPublic.totals.currentMonthlyCost = -1;
  rollbackSnapshot = badPublic;
  const inserted = await client.from("leads").insert({ id: rollback.submissionId, email: rollback.email,
    intent: "save-report", publication_consent: true, email_delivery_status: "pending",
    report_snapshot: { workloads: [{ ...workload, id: "workload-1" }], result: badResult } }).abortSignal(timeout());
  check(!inserted.error, "Rollback fixture insertion failed");
  const rejected = await client.rpc("publish_lead_report", { p_lead_id: rollback.submissionId,
    p_workloads: [publicWorkload(workload)], p_snapshot: badPublic, p_allow_create: true }).abortSignal(timeout());
  check(rejected.error && !(await lead(rollback)).report_id, "Failed publication was associated");
  const orphan = await client.from("reports").select("id", { count: "exact" }).eq("pricing_version", marker).abortSignal(timeout());
  check(!orphan.error && orphan.count === 0, "Failed publication left a report");
  pass("report insertion failure leaves no report or association");
} catch (error) {
  failed = true;
  // Never print provider errors or request bodies.
  console.error(error instanceof VerificationError ? error.message :
    `Verification failed during ${stage}. Check the isolated project using the recorded identifiers.`);
} finally {
  if (rollbackSnapshot) {
    try {
      const found = await client.from("reports").select("id,optimization_snapshot").eq("pricing_version", marker).abortSignal(timeout());
      if (found.error) throw new Error();
      for (const row of found.data) {
        if (isDeepStrictEqual(row.optimization_snapshot, rollbackSnapshot)) recordReport(row.id);
        else { failed = true; console.error(`Unexpected matching marker; review report ${row.id}`); }
      }
    } catch { failed = true; console.error(`Rollback cleanup needs review: marker ${marker}`); }
  }
  // Recover exact report IDs from our UUID/email pairs, including after a timed-out response.
  for (const [id, email] of leads) {
    try {
      const found = await client.from("leads").select("id,report_id").eq("id", id).eq("email", email)
        .maybeSingle().abortSignal(timeout());
      if (found.error) throw new Error();
      if (found.data?.report_id) {
        try { await verifyReportOwnership(found.data.report_id, id); }
        catch { console.error(`Unverified association: report ${found.data.report_id}`); throw new Error(); }
      }
      const removed = await client.from("leads").delete().eq("id", id).eq("email", email).abortSignal(timeout());
      if (removed.error) throw new Error();
    } catch { failed = true; console.error(`Cleanup needs review: lead ${id}`); }
  }
  // Only IDs obtained from the synthetic leads above are eligible for deletion.
  for (const id of reports) {
    try {
      const removed = await client.from("reports").delete().eq("id", id).abortSignal(timeout());
      if (removed.error) throw new Error();
    } catch { failed = true; console.error(`Cleanup needs review: report ${id}`); }
  }
  for (const hash of buckets) {
    try {
      const removed = await client.from("rate_limits").delete().eq("ip_hash", hash)
        .in("scope", ["lead_capture", "report_creation"]).abortSignal(timeout());
      if (removed.error) throw new Error();
    } catch { failed = true; console.error(`Cleanup needs review: rate hash ${hash}`); }
  }
  await server?.close();
  cleanupComplete = !failed;
  record();
  globalThis.fetch = originalFetch;
}
for (const result of results) console.log(result);
console.log("Association-update failure and client-role permissions require separate SQL verification.");
console.log(`Synthetic identifier manifest: ${path.relative(process.cwd(), manifestPath)}`);
if (failed) process.exitCode = 1;

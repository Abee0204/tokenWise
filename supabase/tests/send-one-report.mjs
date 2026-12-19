import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import nextEnv from "@next/env";
import { createClient } from "@supabase/supabase-js";
import { createServer } from "vite";
import { z } from "zod";

// Explicit, one-shot operator action. Never rerun after an ambiguous outcome.
nextEnv.loadEnvConfig(process.cwd(), true, { info() {}, error() {} });
const env = process.env;
const url = env.TOKENWISE_TEST_SUPABASE_URL?.trim();
const key = env.TOKENWISE_TEST_SUPABASE_SECRET_KEY?.trim();
const mainKey = env.SUPABASE_SECRET_KEY?.trim() || env.SUPABASE_SERVICE_ROLE_KEY?.trim();
const ref = url?.match(/^https:\/\/([a-z0-9]{20})\.supabase\.co\/?$/)?.[1];
let mainHost;
try { mainHost = new URL(env.SUPABASE_URL).hostname; } catch { /* fail closed */ }
const id = process.argv.find((a) => a.startsWith("--submission-id="))?.split("=")[1];
const recipient = env.RESEND_TEST_RECIPIENT?.trim().toLowerCase();
const sender = env.RESEND_FROM_EMAIL?.trim();
if (!process.argv.includes("--approve-one-email") || !ref ||
    !process.argv.includes(`--confirm-isolated-project=${ref}`) ||
    !/^[a-z0-9]{20}\.supabase\.co$/.test(mainHost ?? "") ||
    mainHost === `${ref}.supabase.co` || !key || !mainKey || key === mainKey ||
    key.startsWith("sb_publishable_") || !z.uuid().safeParse(id).success ||
    !z.email().safeParse(recipient).success || !env.RESEND_API_KEY ||
    !/^(?:TokenWise <onboarding@resend\.dev>|onboarding@resend\.dev)$/.test(sender ?? "")) {
  console.error("Explicit approval, a fresh UUID, registered recipient, testing sender and distinct test configuration are required.");
  process.exit(1);
}

env.SUPABASE_URL = url;
env.SUPABASE_SECRET_KEY = key;
delete env.SUPABASE_SERVICE_ROLE_KEY;
env.NODE_ENV = "development";
env.RESEND_ENABLED = "true"; // Process-local only. Nothing is written to .env.local.
env.RATE_LIMIT_SECRET = randomBytes(32).toString("hex");
env.VERCEL = "1";
const originalFetch = globalThis.fetch;
let providerRequests = 0;
globalThis.fetch = (input, init) => {
  const address = String(input instanceof Request ? input.url : input);
  if (address.startsWith(`${url.replace(/\/$/, "")}/`)) return originalFetch(input, init);
  if (address === "https://api.resend.com/emails" && providerRequests === 0) {
    providerRequests++;
    return originalFetch(input, init);
  }
  throw new Error("Request blocked by one-shot guard");
};
const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const timeout = () => AbortSignal.timeout(15000);
let server;
let hash;
try {
  const existing = await client.from("leads").select("id").eq("id", id).abortSignal(timeout()).maybeSingle();
  if (existing.error || existing.data) throw new Error("Submission ID is unavailable");
  server = await createServer({
    configFile: false, logLevel: "silent", appType: "custom",
    server: { middlewareMode: true, hmr: false, watch: null },
    resolve: { alias: [{ find: /^server-only$/, replacement: fileURLToPath(new URL("../../node_modules/server-only/empty.js", import.meta.url)) }] },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  const { createLeadHandler } = await server.ssrLoadModule("/src/lib/tokenwise/leads/handler.ts");
  const { optimizeWorkloads } = await server.ssrLoadModule("/src/lib/tokenwise/engine/index.ts");
  const { renderReportEmail } = await server.ssrLoadModule("/src/lib/tokenwise/email/report-template.ts");
  const { hashIp } = await server.ssrLoadModule("/src/lib/security/rate-limit.ts");
  const ip = `2001:db8:${randomBytes(10).toString("hex").match(/.{4}/g).join(":")}:1`;
  hash = hashIp(ip, env.RATE_LIMIT_SECRET);
  const workloads = [{
    id: "workload-1", providerId: "openai", modelId: "openai:gpt-6.3-astra",
    monthlyRequests: 10000, averageInputTokens: 1000, averageOutputTokens: 500,
    taskType: "Chat", qualityRequirement: "Cheapest that works", repeatedPrefixPercent: 0, batchEligiblePercent: 0,
  }];
  const result = optimizeWorkloads(workloads);
  if (result.totals.monthlySavings < 50 || result.totals.monthlySavings > 1000) throw new Error("Invalid fixture");
  const formatted = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(result.totals.monthlySavings);
  if (!renderReportEmail({ result }).text.includes(`Estimated monthly savings: ${formatted}`)) throw new Error("Template mismatch");
  const response = await createLeadHandler()(new Request("http://localhost/api/leads", {
    method: "POST", headers: { "content-type": "application/json", "x-vercel-forwarded-for": ip },
    body: JSON.stringify({ submissionId: id, email: recipient, intent: "save-report", consent: true, workloads }),
  }));
  const body = await response.json();
  const stored = await client.from("leads").select("email_delivery_status,resend_message_id,report_snapshot")
    .eq("id", id).eq("email", recipient).single().abortSignal(timeout());
  if (response.status !== 200 || body.emailStatus !== "accepted" || providerRequests !== 1 ||
      stored.error || stored.data.email_delivery_status !== "accepted" || !stored.data.resend_message_id ||
      stored.data.report_snapshot?.result?.totals?.monthlySavings !== result.totals.monthlySavings) {
    throw new Error("Acceptance or storage could not be confirmed");
  }
  console.log("One provider request accepted; message ID persisted and financial snapshot verified. Inbox arrival is unconfirmed.");
} catch {
  process.exitCode = 1;
  console.error(`Verification incomplete. Provider requests attempted: ${providerRequests}. Do not retry. Inspect the isolated lead using the supplied submission ID.`);
} finally {
  if (hash) {
    const cleanup = await client.from("rate_limits").delete().eq("scope", "lead_capture").eq("ip_hash", hash).abortSignal(timeout());
    if (cleanup.error) { process.exitCode = 1; console.error("Synthetic rate bucket cleanup failed."); }
  }
  await server?.close();
  env.RESEND_ENABLED = "false";
  globalThis.fetch = originalFetch;
}

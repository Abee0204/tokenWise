import { createHmac, randomBytes } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import nextEnv from "@next/env";
import { createClient } from "@supabase/supabase-js";

// Explicit opt-in: creates and removes only randomly identified synthetic counters.
if (!process.argv.includes("--confirm-synthetic")) {
  console.error("Pass --confirm-synthetic to run against the configured Supabase project.");
  process.exit(1);
}
nextEnv.loadEnvConfig(process.cwd(), true, { info() {}, error() {} });
const url = process.env.SUPABASE_URL?.trim();
const key = process.env.SUPABASE_SECRET_KEY?.trim() || process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
const secret = process.env.RATE_LIMIT_SECRET?.trim();
if (!url || !key || !secret || Buffer.byteLength(secret) < 32) {
  console.error("Supabase and rate-limit configuration are required.");
  process.exit(1);
}
const client = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});
const hashes = Array.from({ length: 3 }, () =>
  createHmac("sha256", secret).update(`synthetic-rate-limit-test:${randomBytes(32).toString("hex")}`).digest("hex"));
const policies = { gemini_intake: [5, 600], lead_capture: [3, 3600], report_creation: [10, 3600] };
function assert(condition, message) { if (!condition) throw new Error(message); }
async function consume(scope, hash) {
  const { data, error } = await client.rpc("consume_rate_limit", { p_scope: scope, p_ip_hash: hash })
    .abortSignal(AbortSignal.timeout(15000));
  assert(!error && Array.isArray(data) && data.length === 1, "RPC failed or returned an invalid result.");
  const row = data[0];
  const seconds = policies[scope][1];
  const reset = Date.parse(row.reset_at);
  assert(typeof row.allowed === "boolean" && Number.isInteger(row.remaining) &&
    row.remaining >= 0 && row.remaining <= policies[scope][0] &&
    Number.isFinite(reset) && reset % (seconds * 1000) === 0 &&
    Number.isInteger(row.retry_after_seconds) && row.retry_after_seconds >= 1 &&
    row.retry_after_seconds <= seconds, "Invalid RPC decision or window.");
  return row;
}
let failed = false;
try {
  // Avoid crossing a boundary during the initial checks.
  const now = Date.now() / 1000;
  assert(3600 - now % 3600 > 120 && 600 - now % 600 > 120, "Too close to a window boundary. Run later.");
  const first = [];
  for (let i = 0; i < 6; i++) first.push(await consume("gemini_intake", hashes[0]));
  assert(first.every((r, i) => r.allowed === (i < 5) && r.remaining === Math.max(4 - i, 0) &&
    r.reset_at === first[0].reset_at), "Gemini sequence failed.");
  console.log("Gemini: five allowed, sixth blocked; remaining counts and UTC reset verified.");
  const independent = await consume("gemini_intake", hashes[1]);
  assert(independent.allowed && independent.remaining === 4, "Independent identity failed.");
  for (const scope of ["lead_capture", "report_creation"]) {
    const limit = policies[scope][0];
    for (let i = 0; i <= limit; i++) {
      const row = await consume(scope, hashes[0]);
      assert(row.allowed === (i < limit) && row.remaining === Math.max(limit - i - 1, 0), "Separate policy failed.");
    }
  }
  console.log("Independent identity and separate lead/report policies verified.");
  const concurrent = await Promise.all(Array.from({ length: 20 }, () => consume("gemini_intake", hashes[2])));
  assert(concurrent.filter((r) => r.allowed).length === 5 &&
    concurrent.every((r) => r.reset_at === first[0].reset_at), "Concurrent limit failed.");
  console.log("Concurrency: 5 allowed and 15 blocked across 20 RPC calls.");
  const wait = first[0].retry_after_seconds + 3;
  console.log(`Waiting ${wait} seconds for the real database window to expire.`);
  await sleep(wait * 1000);
  const renewed = await consume("gemini_intake", hashes[0]);
  assert(renewed.allowed && renewed.remaining === 4 && Date.parse(renewed.reset_at) > Date.parse(first[0].reset_at),
    "Window renewal failed.");
  console.log("Expired window: new allowance and reset verified.");
} catch (error) {
  failed = true;
  // Only locally authored assertion messages are printed.
  const message = error instanceof Error && /^(RPC failed|Invalid RPC|Too close|Gemini sequence|Independent identity|Separate policy|Concurrent limit|Expired window)/.test(error.message)
    ? error.message : "Verification failed.";
  console.error(message);
} finally {
  try {
    const { error } = await client.from("rate_limits").delete().in("ip_hash", hashes)
      .in("scope", Object.keys(policies)).abortSignal(AbortSignal.timeout(15000));
    if (error) throw new Error("cleanup");
    console.log("Synthetic counters cleaned up.");
  } catch {
    failed = true;
    console.error("Synthetic cleanup failed. Expired counters remain eligible for scheduled cleanup.");
  }
}
if (failed) process.exitCode = 1;

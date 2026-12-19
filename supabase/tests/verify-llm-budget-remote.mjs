import nextEnv from "@next/env";
import { createClient } from "@supabase/supabase-js";
import { setTimeout as sleep } from "node:timers/promises";

// This test deliberately freezes accounting. Use a disposable, separately
// provisioned Supabase project. There is no cleanup or application-key fallback.
nextEnv.loadEnvConfig(process.cwd(), true, { info() {}, error() {} });
const url = process.env.TOKENWISE_TEST_SUPABASE_URL?.trim();
const key = process.env.TOKENWISE_TEST_SUPABASE_SECRET_KEY?.trim();
const appUrl = process.env.SUPABASE_URL?.trim();
const appKey = process.env.SUPABASE_SECRET_KEY?.trim() || process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
const match = url?.match(/^https:\/\/([a-z0-9]{20})\.supabase\.co\/?$/);
const confirmation = process.argv.find((arg) => arg.startsWith("--confirm-isolated-project="))?.split("=")[1];
let appHost;
try { appHost = new URL(appUrl).hostname; } catch { /* fail closed below */ }
if (!match || confirmation !== match[1] || !key || key.startsWith("sb_publishable_") ||
  !/^[a-z0-9]{20}\.supabase\.co$/.test(appHost ?? "") ||
  appHost === `${match[1]}.supabase.co` || key === appKey) {
  console.error("Provide a distinct disposable test project URL and server key, the application URL, and --confirm-isolated-project=<test-project-ref>.");
  process.exit(1);
}

const client = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});
const assert = (condition, message) => { if (!condition) throw new Error(message); };
const timeout = () => AbortSignal.timeout(20000);
async function rpc(name, args) {
  const { data, error } = await client.rpc(name, args).abortSignal(timeout());
  assert(!error && Array.isArray(data) && data.length === 1, "RPC failed.");
  return data[0];
}
const reserve = (maximum, limit = 100) => rpc("reserve_llm_budget", {
  p_max_microusd: maximum, p_limit_microusd: limit,
});
const reconcile = (id, actual, error = false) => rpc("reconcile_llm_budget", {
  p_reservation_id: id, p_actual_microusd: actual, p_accounting_error: error,
});
async function row(table, column, value) {
  const result = await client.from(table).select("*").eq(column, value).single().abortSignal(timeout());
  assert(!result.error && result.data, "Test record could not be read.");
  return result.data;
}
async function requireEmptyProject() {
  for (const table of ["llm_daily_usage", "llm_usage_reservations", "reports", "leads", "rate_limits"]) {
    const { count, error } = await client.from(table).select("*", { count: "exact", head: true }).abortSignal(timeout());
    assert(!error && count === 0, "Test project must have empty application tables.");
  }
}

try {
  await requireEmptyProject();
  const results = await Promise.all(Array.from({ length: 20 }, () => reserve(10)));
  const held = results.filter((r) => r.status === "reserved");
  assert(held.length === 10 && results.filter((r) => r.status === "exhausted").length === 10 &&
    new Set(held.map((r) => r.reservation_id)).size === 10, "Concurrent reservation check failed.");
  const reset = Date.parse(held[0].reset_at);
  assert(Number.isFinite(reset) && reset % 86400000 === 0 &&
    results.every((r) => Date.parse(r.reset_at) === reset), "UTC reset check failed.");
  const day = new Date(reset - 86400000).toISOString().slice(0, 10);
  assert(reset - Date.now() > 120000, "Too close to UTC rollover. Dispose of this test project before rerunning.");
  let daily = await row("llm_daily_usage", "budget_date", day);
  assert(daily.reserved_microusd === 100 && daily.confirmed_microusd === 0 &&
    daily.total_requests === 10, "Initial accounting check failed.");

  const first = await reconcile(held[0].reservation_id, 4);
  const duplicate = await reconcile(held[0].reservation_id, 4);
  assert(first.status === "confirmed" && !first.accounting_error &&
    duplicate.status === "confirmed" && !duplicate.accounting_error, "Reconciliation failed.");
  const boundary = await reserve(6);
  assert(boundary.status === "reserved" && boundary.remaining_microusd === 0 &&
    (await reserve(1)).status === "exhausted", "Exact boundary or rejection failed.");

  const unknown = await reconcile(held[1].reservation_id, null);
  const unknownAgain = await reconcile(held[1].reservation_id, null);
  daily = await row("llm_daily_usage", "budget_date", day);
  assert(unknown.status === "uncertain" && unknownAgain.status === "uncertain" &&
    daily.reserved_microusd === 96 && daily.confirmed_microusd === 4 &&
    daily.uncertain_requests === 1, "Unknown usage must retain its reservation.");
  assert((await reconcile(held[1].reservation_id, 3)).status === "confirmed", "Uncertain reconciliation failed.");

  // Simulate a previous UTC day's reservation in this disposable project.
  const previousDay = new Date(reset - 2 * 86400000).toISOString().slice(0, 10);
  const insertDay = await client.from("llm_daily_usage").insert({
    budget_date: previousDay, daily_limit_microusd: 100, reserved_microusd: 10, total_requests: 1,
  }).abortSignal(timeout());
  assert(!insertDay.error, "Previous-day fixture could not be created.");
  const insertReservation = await client.from("llm_usage_reservations").insert({
    budget_date: previousDay, created_at: `${previousDay}T12:00:00Z`, reserved_microusd: 10,
  }).select("id").single().abortSignal(timeout());
  assert(!insertReservation.error && insertReservation.data?.id, "Previous-day reservation could not be created.");
  const previous = await reconcile(insertReservation.data.id, 3);
  const previousBalance = await row("llm_daily_usage", "budget_date", previousDay);
  daily = await row("llm_daily_usage", "budget_date", day);
  assert(previous.status === "confirmed" && previousBalance.reserved_microusd === 0 &&
    previousBalance.confirmed_microusd === 3 && daily.reserved_microusd === 86 &&
    daily.confirmed_microusd === 7 && daily.uncertain_requests === 0, "Previous-day reconciliation failed.");

  for (const limit of [0, 5000001]) {
    const { error } = await client.rpc("reserve_llm_budget", {
      p_max_microusd: 1, p_limit_microusd: limit,
    }).abortSignal(timeout());
    assert(error, "Invalid limit was accepted.");
  }
  if (process.argv.includes("--wait-for-utc-rollover")) {
    const delay = Math.max(0, reset - Date.now()) + 3000;
    assert(delay <= 86403000, "Local clock differs from the database clock.");
    console.log("Waiting for the next UTC day in the disposable project.");
    await sleep(delay);
    const next = await reserve(1);
    assert(next.status === "reserved" && Date.parse(next.reset_at) > reset &&
      next.remaining_microusd === 99, "UTC rollover failed.");
    assert((await reconcile(next.reservation_id, 0)).status === "confirmed", "New-day reconciliation failed.");
  } else {
    console.log("Real UTC rollover skipped; pass --wait-for-utc-rollover to verify it.");
  }
  const overrun = await reconcile(boundary.reservation_id, 7);
  assert(overrun.status === "confirmed" && overrun.accounting_error &&
    (await reserve(1)).status === "blocked", "Overrun did not freeze reservations.");
  const conflict = await reconcile(held[0].reservation_id, 5);
  const conflicted = await row("llm_usage_reservations", "id", held[0].reservation_id);
  assert(conflict.accounting_error && conflicted.discrepancy_microusd === 5 &&
    conflicted.actual_microusd === 4, "Conflicting reconciliation was not recorded.");
  console.log("Passed: concurrency, boundary, rejection, reconciliation, uncertainty, UTC-day attribution and discrepancy freeze.");
  console.log("Synthetic accounting remains in the disposable project. Decommission it after review.");
} catch (error) {
  // Only locally authored assertion messages may be printed.
  const safe = error instanceof Error && /^[A-Za-z][A-Za-z ,.-]+(?:failed|check failed|created|read|freeze reservations)\.?$/.test(error.message);
  console.error(safe ? error.message : "Verification failed. Inspect the disposable test project; do not reuse it.");
  process.exitCode = 1;
}

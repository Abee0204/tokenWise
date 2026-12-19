import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("../../supabase/server", () => ({ getSupabaseAdmin: () => null }));
vi.mock("resend", () => ({ Resend: class { emails = { send: () => { throw new Error("Unexpected live send"); } }; } }));
import { optimizeWorkloads } from "../engine";
import { reportRequestFeedback } from "../leads/feedback";
import { createReportDelivery, emailConfiguration, type EmailStore } from "./delivery";
import { renderReportEmail } from "./report-template";
import type { WorkloadInput } from "../types";

const workload: WorkloadInput = {
  id: "test", providerId: "openai", modelId: "openai:gpt-6.3-astra",
  monthlyRequests: 10000, averageInputTokens: 1000, averageOutputTokens: 500,
  taskType: "Chat", qualityRequirement: "Cheapest that works", repeatedPrefixPercent: 0, batchEligiblePercent: 0,
};
const snapshot = { workloads: [workload], result: optimizeWorkloads([workload]) };
const env = { RESEND_ENABLED: "true", RESEND_API_KEY: "re_test", RESEND_FROM_EMAIL: "TokenWise <reports@example.com>" };
function storage() {
  let state: Awaited<ReturnType<EmailStore["status"]>> = "pending";
  const store: EmailStore = {
    claim: vi.fn(async () => { if (state !== "pending") return false; state = "sending"; return true; }),
    status: vi.fn(async () => state),
    finish: vi.fn(async (_id, status) => { state = status; }),
  };
  return { store, state: () => state };
}
const accepted = () => vi.fn(async () => ({ data: { id: "message-id" }, error: null }));
describe("transactional report email", () => {
  it("renders actual financial values, methods, limitations and text", () => {
    const message = renderReportEmail(snapshot);
    expect(message.text).toContain("Current monthly cost: $280.00");
    expect(message.text).toContain("Estimated monthly savings: $278.50");
    expect(message.text).toContain("Estimated annual savings: $3,342.00");
    expect(message.text).toContain("Workload 1:");
    expect(message.text).toContain("Model selection");
    expect(message.text).toContain("estimates");
    expect(message.html).toContain("$278.50");
    expect(message.html).not.toContain("http");
  });
  it("escapes content in HTML and rejects invalid snapshots", () => {
    const altered = structuredClone(snapshot);
    altered.result.workloads[0].explanation = '<img src=x onerror="bad">&';
    const message = renderReportEmail(altered);
    expect(message.html).toContain("&lt;img");
    expect(message.html).not.toContain("<img");
    expect(message.text).toContain('<img src=x onerror="bad">&');
    expect(() => renderReportEmail({ result: {} })).toThrow();
  });
  it("requires explicit enablement and a valid sender", async () => {
    expect(emailConfiguration({}).kind).toBe("disabled");
    expect(emailConfiguration({ ...env, RESEND_FROM_EMAIL: "bad\naddress" }).kind).toBe("invalid");
    expect(emailConfiguration({ ...env, NODE_ENV: "production", RESEND_FROM_EMAIL: "onboarding@resend.dev" }).kind).toBe("invalid");
    expect(emailConfiguration({ ...env, NODE_ENV: "development", RESEND_FROM_EMAIL: "" }).kind).toBe("ready");
    const { store } = storage();
    const send = accepted();
    expect(await createReportDelivery(store, send, {})("id", "test@example.com", snapshot)).toBe("pending");
    expect(store.claim).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });
  it("claims once under concurrent submissions and persists provider acceptance", async () => {
    const { store, state } = storage();
    const send = accepted();
    const deliver = createReportDelivery(store, send, env);
    const outcomes = await Promise.all([deliver("id", "test@example.com", snapshot), deliver("id", "test@example.com", snapshot)]);
    expect(outcomes).toContain("accepted");
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ idempotencyKey: "tokenwise-report/id" }));
    expect(store.finish).toHaveBeenCalledWith("id", "accepted", "message-id");
    expect(state()).toBe("accepted");
    expect(await deliver("id", "test@example.com", snapshot)).toBe("accepted");
    expect(send).toHaveBeenCalledTimes(1);
  });
  it("records rejection and never retries it", async () => {
    const { store } = storage();
    const send = vi.fn(async () => ({ data: null, error: { statusCode: 429 } }));
    const deliver = createReportDelivery(store, send, env);
    expect(await deliver("id", "test@example.com", snapshot)).toBe("failed");
    expect(await deliver("id", "test@example.com", snapshot)).toBe("failed");
    expect(send).toHaveBeenCalledTimes(1);
  });
  it("retains uncertain outcomes for timeouts and ambiguous provider failures", async () => {
    const { store } = storage();
    const send = vi.fn(async () => { throw new Error("timeout"); });
    const deliver = createReportDelivery(store, send, env);
    expect(await deliver("id", "test@example.com", snapshot)).toBe("uncertain");
    expect(await deliver("id", "test@example.com", snapshot)).toBe("uncertain");
    expect(send).toHaveBeenCalledTimes(1);
    expect(store.finish).toHaveBeenCalledWith("id", "uncertain", undefined);
  });
  it("does not resend after acceptance when the database update fails", async () => {
    const { store } = storage();
    store.finish = vi.fn(async () => { throw new Error("database unavailable"); });
    const send = accepted();
    const deliver = createReportDelivery(store, send, env);
    expect(await deliver("id", "test@example.com", snapshot)).toBe("uncertain");
    expect(await deliver("id", "test@example.com", snapshot)).toBe("uncertain");
    expect(send).toHaveBeenCalledTimes(1);
  });
  it("never sends if the claim fails or the snapshot is invalid", async () => {
    const { store } = storage();
    store.claim = vi.fn(async () => { throw new Error("unavailable"); });
    const send = accepted();
    const deliver = createReportDelivery(store, send, env);
    expect(await deliver("id", "test@example.com", snapshot)).toBe("uncertain");
    expect(await deliver("id", "test@example.com", {})).toBe("failed");
    expect(send).not.toHaveBeenCalled();
  });
  it("uses accurate frontend language for each outcome", () => {
    expect(reportRequestFeedback("accepted")).toContain("accepted for sending");
    expect(reportRequestFeedback("failed")).toContain("contact was saved");
    expect(reportRequestFeedback("uncertain")).toContain("could not confirm");
    expect(reportRequestFeedback("pending")).toContain("unavailable");
  });
});

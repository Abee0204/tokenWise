import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("../../supabase/server", () => ({ getSupabaseAdmin: () => db }));
vi.mock("../../security/rate-limit", () => ({ consumeRateLimit: vi.fn() }));

import { optimizeWorkloads } from "../engine";
import { createLeadHandler } from "../leads/handler";
import { createReportDelivery, type EmailStore } from "../email/delivery";
import { renderReportEmail } from "../email/report-template";
import { publishForLead } from "./lead-publication";
import { makePublicSnapshot } from "./snapshot";

const workload = {
  id: "private person@example.com", providerId: "openai" as const, modelId: "openai:gpt-6.3-astra",
  monthlyRequests: 10000, averageInputTokens: 1000, averageOutputTokens: 500,
  taskType: "Chat" as const, qualityRequirement: "Cheapest that works" as const,
  repeatedPrefixPercent: 0, batchEligiblePercent: 0,
};
const result = optimizeWorkloads([workload]);
const reportId = "123e4567-e89b-42d3-a456-426614174000";
const origin = "https://tokenwise.example";
const url = `${origin}/reports/${reportId}`;
const environment = { NODE_ENV: "production", TOKENWISE_PUBLIC_URL: origin };
const allowed = async () => ({ allowed: true, remaining: 2, resetAt: "2099-01-01T00:00:00Z", retryAfterSeconds: 3600 });
function request(extra: object = {}) {
  return new Request("https://untrusted.example/api/leads", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ submissionId: reportId, email: "synthetic@example.com", intent: "save-report",
      consent: true, workloads: [workload], ...extra }),
  });
}
const saved = async () => "saved" as const;

describe("consented report email", () => {
  it("keeps standalone email available without publication or canonical configuration", async () => {
    const publish = vi.fn();
    const deliver = vi.fn(async () => "accepted" as const);
    const handler = createLeadHandler(allowed, saved, deliver, publish, {});
    expect((await handler(request())).status).toBe(200);
    expect(publish).not.toHaveBeenCalled();
    expect(deliver).toHaveBeenCalledWith(reportId, "synthetic@example.com", expect.anything(), undefined);
  });

  it("publishes server-calculated data before sending the trusted link", async () => {
    const publish = vi.fn(async () => ({ kind: "published" as const, url }));
    const persist = vi.fn(saved);
    const deliver = vi.fn(async () => "accepted" as const);
    const response = await createLeadHandler(allowed, persist, deliver, publish, environment)(request({ publishReport: true }));
    expect(response.status).toBe(200);
    expect(persist).toHaveBeenCalledWith(expect.objectContaining({ publication_consent: true,
      report_snapshot: expect.objectContaining({ result: expect.objectContaining({ totals: result.totals }) }) }));
    expect(publish).toHaveBeenCalledWith(expect.any(Request), reportId, expect.objectContaining({ totals: result.totals }), origin);
    expect(deliver).toHaveBeenCalledWith(reportId, "synthetic@example.com", expect.anything(), url);
    expect(publish.mock.invocationCallOrder[0]).toBeLessThan(deliver.mock.invocationCallOrder[0]);
  });

  it("rejects untrusted IDs, URLs, financial totals and non-report consent", async () => {
    const persist = vi.fn(saved);
    const handler = createLeadHandler(allowed, persist, undefined, undefined, environment);
    for (const extra of [{ reportId }, { reportUrl: url }, { monthlySavings: 9999 },
      { intent: "consultation", publishReport: true }]) {
      expect((await handler(request(extra))).status).toBe(400);
    }
    expect(persist).not.toHaveBeenCalled();
  });

  it("fails safely for missing, insecure or local production origins", async () => {
    const persist = vi.fn(saved);
    for (const value of [undefined, "http://tokenwise.example", "https://localhost:3000", "https://tokenwise.example/path"]) {
      const response = await createLeadHandler(allowed, persist, undefined, undefined,
        { NODE_ENV: "production", TOKENWISE_PUBLIC_URL: value })(request({ publishReport: true }));
      expect(response.status).toBe(503);
      expect(await response.json()).toMatchObject({ error: { code: "PUBLICATION_UNAVAILABLE" } });
    }
    expect(persist).not.toHaveBeenCalled();
  });

  it("does not send when publication fails or is rate limited", async () => {
    const deliver = vi.fn(async () => "accepted" as const);
    for (const [outcome, status] of [[{ kind: "unavailable" }, 503], [{ kind: "limited", retryAfter: 60 }, 429]] as const) {
      const response = await createLeadHandler(allowed, saved, deliver, async () => outcome, environment)(request({ publishReport: true }));
      expect(response.status).toBe(status);
      if (status === 429) expect(response.headers.get("Retry-After")).toBe("60");
    }
    expect(deliver).not.toHaveBeenCalled();
  });

  it("preserves publication when email fails", async () => {
    const publish = vi.fn(async () => ({ kind: "published" as const, url }));
    const response = await createLeadHandler(allowed, saved, async () => "failed", publish, environment)(request({ publishReport: true }));
    expect(await response.json()).toMatchObject({ ok: true, emailStatus: "failed" });
    expect(publish).toHaveBeenCalledOnce();
  });

  it("renders the same financial values and a safe link in both formats", () => {
    const message = renderReportEmail({ result }, url);
    const snapshot = makePublicSnapshot(result);
    expect(result.totals).toMatchObject(snapshot.totals);
    expect(JSON.stringify(snapshot)).not.toContain("person@example.com");
    expect(message.html).toContain(`href="${url}"`);
    expect(message.html).toContain(`<br>${url}</p>`);
    expect(message.text).toContain(url);
    expect(message.text).toContain("$278.50");
    expect(message.html).toContain("$3,342.00");
    expect(renderReportEmail({ result }).html).not.toContain("View full optimization report");
    expect(renderReportEmail({ result }).html).not.toContain(url);
    expect(renderReportEmail({ result }).text).not.toContain(url);
    for (const bad of ["javascript:alert(1)", "https://evil.example/reports/not-a-uuid",
      url + "?x=1", `http://localhost:3000/reports/${reportId}`]) {
      expect(() => renderReportEmail({ result }, bad)).toThrow();
    }
  });

  it("claims once for concurrent sends and never resends a changed payload", async () => {
    let state: Awaited<ReturnType<EmailStore["status"]>> = "pending";
    const store: EmailStore = {
      claim: async () => { if (state !== "pending") return false; state = "sending"; return true; },
      status: async () => state, finish: async (_id, status) => { state = status; },
    };
    const send = vi.fn(async () => ({ data: { id: randomUUID() }, error: null }));
    const deliver = createReportDelivery(store, send, { RESEND_ENABLED: "true", RESEND_API_KEY: "re_test",
      RESEND_FROM_EMAIL: "reports@example.com" });
    await Promise.all([deliver(reportId, "synthetic@example.com", { result }, url),
      deliver(reportId, "synthetic@example.com", { result }, url)]);
    await deliver(reportId, "synthetic@example.com", { result }, undefined);
    expect(send).toHaveBeenCalledOnce();
  });
});

describe("lead publication adapter", () => {
  it("enforces report rate limits before the atomic RPC and reuses only associated reports", async () => {
    let associated: string | null = null;
    db.from.mockReturnValue({ select: () => ({ eq: () => ({ abortSignal: () => ({
      single: async () => ({ data: { report_id: associated }, error: null }),
    }) }) }) });
    db.rpc.mockReturnValue({ abortSignal: async () => ({ data: reportId, error: null }) });
    const limit = vi.fn(allowed);
    const req = request();
    expect(await publishForLead(req, reportId, result, origin, limit)).toEqual({ kind: "published", url });
    expect(limit).toHaveBeenCalledWith(req, "report_creation");
    expect(db.rpc).toHaveBeenCalledWith("publish_lead_report", expect.objectContaining({
      p_lead_id: reportId, p_allow_create: true, p_snapshot: makePublicSnapshot(result),
    }));
    associated = reportId;
    expect(await publishForLead(req, reportId, result, origin, limit)).toEqual({ kind: "published", url });
    expect(limit).toHaveBeenCalledOnce();
    expect(db.rpc).toHaveBeenLastCalledWith("publish_lead_report", expect.objectContaining({ p_allow_create: false }));
    db.rpc.mockReturnValue({ abortSignal: async () => ({ data: null, error: { code: "22023" } }) });
    expect(await publishForLead(req, reportId, result, origin, limit)).toEqual({ kind: "unavailable" });
  });

  it("fails closed when the limiter or database is unavailable", async () => {
    db.from.mockReturnValue({ select: () => ({ eq: () => ({ abortSignal: () => ({
      single: async () => ({ data: { report_id: null }, error: null }),
    }) }) }) });
    db.rpc.mockClear();
    expect(await publishForLead(request(), reportId, result, origin, async () => null)).toEqual({ kind: "unavailable" });
    expect(db.rpc).not.toHaveBeenCalled();
    db.from.mockReturnValue({ select: () => { throw new Error("unavailable"); } });
    expect(await publishForLead(request(), reportId, result, origin, allowed)).toEqual({ kind: "unavailable" });
  });
});

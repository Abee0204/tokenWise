import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("../../supabase/server", () => ({ getSupabaseAdmin: () => ({ from: mocks.from }) }));
vi.mock("../../security/rate-limit", () => ({ consumeRateLimit: vi.fn() }));
vi.mock("../email/delivery", () => ({ createReportDelivery: () => async () => "pending" }));

import { createLeadHandler } from "./handler";
import { leadIntentForSavings } from "./schema";

const workload = {
  id: "client-workload", providerId: "openai", modelId: "openai:gpt-6.3-astra",
  monthlyRequests: 10000, averageInputTokens: 1000, averageOutputTokens: 500,
  taskType: "Chat", qualityRequirement: "Cheapest that works",
  repeatedPrefixPercent: 0, batchEligiblePercent: 0,
};
const payload = {
  submissionId: "123e4567-e89b-42d3-a456-426614174000",
  email: " Test@Example.com ", company: " Example ", role: " Engineer ",
  spendBand: "100-999", intent: "save-report", consent: true, workloads: [workload],
};
const allowed = async () => ({
  allowed: true, remaining: 2, resetAt: "2026-12-20T00:00:00Z", retryAfterSeconds: 3600,
});
function request(body: unknown) {
  return new Request("http://localhost:3000/api/leads", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  });
}
function storage() {
  const rows = new Map<string, Record<string, unknown>>();
  mocks.from.mockImplementation(() => ({
    insert: (row: Record<string, unknown>) => ({
      select: () => ({ abortSignal: async () => {
        const id = String(row.id);
        if (rows.has(id)) return { error: { code: "23505" } };
        rows.set(id, row);
        return { error: null };
      } }),
    }),
    select: () => ({ eq: (_column: string, id: string) => ({
      abortSignal: () => ({ single: async () => {
        const row = rows.get(id);
        if (!row) return { error: true };
        const { id: _id, ...data } = row;
        void _id;
        return { data, error: null };
      } }),
    }) }),
  }));
  return rows;
}

describe("secure lead capture", () => {
  it("classifies the exact CTA boundaries", () => {
    expect([0, 49.99, 50, 1000, 1000.01].map(leadIntentForSavings))
      .toEqual(["price-drop", "price-drop", "save-report", "save-report", "consultation"]);
  });
  it("normalizes contact details and privately stores a computed report without sending email", async () => {
    const rows = storage();
    const response = await createLeadHandler(allowed)(request(payload));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, status: "saved", emailStatus: "pending" });
    const row = rows.get(payload.submissionId);
    expect(row).toMatchObject({ email: "test@example.com", company: "Example", role: "Engineer",
      intent: "save-report", email_delivery_status: "pending" });
    expect(row?.report_snapshot).toMatchObject({ result: { totals: { monthlySavings: expect.any(Number) } } });
  });
  it("handles retries idempotently and rejects conflicting reuse", async () => {
    const rows = storage();
    const handler = createLeadHandler(allowed);
    expect((await handler(request(payload))).status).toBe(200);
    expect((await handler(request(payload))).status).toBe(200);
    expect((await handler(request({ ...payload, email: "other@example.com" }))).status).toBe(409);
    expect(rows.size).toBe(1);
  });
  it("rejects invalid, oversized, unconsented and manipulated requests", async () => {
    const persist = vi.fn(async () => "saved" as const);
    const handler = createLeadHandler(allowed, persist);
    for (const patch of [{ email: "bad" }, { company: "x".repeat(201) }, { role: "x".repeat(121) },
      { consent: false }, { monthlySavings: 999999 }, { intent: "consultation" },
      { workloads: [{ ...workload, monthlySavings: 999999 }] }, { workloads: [] }]) {
      expect((await handler(request({ ...payload, ...patch }))).status).toBe(400);
    }
    expect((await handler(request({ ...payload, company: "x".repeat(40000) }))).status).toBe(413);
    expect(persist).not.toHaveBeenCalled();
  });
  it("enforces rate limits and fails closed on infrastructure failure", async () => {
    const persist = vi.fn(async () => { throw new Error("database unavailable"); });
    const blocked = createLeadHandler(async () => ({ ...await allowed(), allowed: false, remaining: 0 }), persist);
    const response = await blocked(request(payload));
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("3600");
    expect(persist).not.toHaveBeenCalled();
    expect((await createLeadHandler(async () => null, persist)(request(payload))).status).toBe(503);
    expect((await createLeadHandler(allowed, persist)(request(payload))).status).toBe(503);
  });
  it("stores only the explicit non-report intent without a report or delivery", async () => {
    const rows = storage();
    const response = await createLeadHandler(allowed)(request({
      ...payload, intent: "price-drop", workloads: [{ ...workload, monthlyRequests: 1 }],
    }));
    expect(response.status).toBe(200);
    expect(rows.get(payload.submissionId)).toMatchObject({
      intent: "price-drop", report_snapshot: null, email_delivery_status: "not_requested",
    });
  });
  it("stores consultation interest without a report or delivery", async () => {
    const rows = storage();
    const response = await createLeadHandler(allowed)(request({
      ...payload, intent: "consultation", workloads: [{ ...workload, monthlyRequests: 100000 }],
    }));
    expect(response.status).toBe(200);
    expect(rows.get(payload.submissionId)).toMatchObject({
      intent: "consultation", report_snapshot: null, email_delivery_status: "not_requested",
    });
  });
  it("requires consent and preserves the lead when delivery fails", async () => {
    const rows = storage();
    const deliver = vi.fn(async () => "failed" as const);
    const handler = createLeadHandler(allowed, undefined, deliver);
    expect((await handler(request({ ...payload, consent: false }))).status).toBe(400);
    expect(deliver).not.toHaveBeenCalled();
    const response = await handler(request(payload));
    expect(await response.json()).toEqual({ ok: true, status: "saved", emailStatus: "failed" });
    expect(rows.has(payload.submissionId)).toBe(true);
    expect(deliver).toHaveBeenCalledOnce();
  });
  it("never sends report email for other intents or conflicting submissions", async () => {
    storage();
    const deliver = vi.fn(async () => "accepted" as const);
    const handler = createLeadHandler(allowed, undefined, deliver);
    expect((await handler(request({ ...payload, intent: "price-drop", workloads: [{ ...workload, monthlyRequests: 1 }] }))).status).toBe(200);
    expect((await handler(request(payload))).status).toBe(409);
    expect(deliver).not.toHaveBeenCalled();
  });
});

import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const mocks = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("../../supabase/server", () => ({ getSupabaseAdmin: () => ({ from: mocks.from }) }));
vi.mock("../../security/rate-limit", () => ({ consumeRateLimit: vi.fn() }));
import { optimizeWorkloads } from "../engine";
import { makePublicSnapshot, publicReportSchema, publicWorkload, reportRequestSchema } from "./snapshot";
import { createReportHandler, getPublicReport } from "./service";

const workload = {
  id: "private-person@example.com", providerId: "openai" as const, modelId: "openai:gpt-6.3-astra",
  monthlyRequests: 10000, averageInputTokens: 1000, averageOutputTokens: 500,
  taskType: "Chat" as const, qualityRequirement: "Cheapest that works" as const,
  repeatedPrefixPercent: 0, batchEligiblePercent: 0,
};
const input = publicWorkload(workload);
const payload = () => ({ creationKey: randomUUID(), publish: true, workloads: [input] });
const request = (body: unknown) => new Request("http://localhost/api/reports", {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
});
const allowed = async () => ({ allowed: true, remaining: 9, resetAt: "2099-01-01T00:00:00Z", retryAfterSeconds: 3600 });
function database() {
  const rows = new Map<string, Record<string, unknown>>();
  mocks.from.mockImplementation(() => ({
    insert: (record: Record<string, unknown>) => ({ abortSignal: async () => {
      const key = String(record.creation_key);
      if (rows.has(key)) return { error: { code: "23505" } };
      rows.set(key, record);
      return { error: null };
    } }),
    select: () => ({ eq: (column: string, value: string) => ({
      abortSignal: () => ({
        single: async () => ({ data: column === "creation_key" ? rows.get(value) : null, error: null }),
        maybeSingle: async () => ({ data: [...rows.values()].find((r) => r.id === value) ?? null, error: null }),
      }),
    }) }),
  }));
  return rows;
}

describe("public report snapshots", () => {
  it("calculates and stores an allowlisted snapshot without identity or free text", async () => {
    const rows = database();
    const response = await createReportHandler(allowed)(request(payload()));
    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body.url).toBe(`/reports/${body.id}`);
    expect(reportRequestSchema.safeParse({ ...payload(), workloads: [{ ...input, id: "private@example.com" }] }).success).toBe(false);
    const row = [...rows.values()][0];
    expect(row.monthly_savings).toBe(optimizeWorkloads([workload]).totals.monthlySavings);
    expect(JSON.stringify(row)).not.toContain("private-person");
    expect(JSON.stringify(row)).not.toContain("@example.com");
    expect(row.workload_snapshot).toEqual([input]);
  });
  it("rejects invalid, private and manipulated financial input before limiting", async () => {
    const limit = vi.fn(allowed);
    const handler = createReportHandler(limit);
    for (const body of [
      { ...payload(), email: "private@example.com" }, { ...payload(), publish: false },
      { ...payload(), workloads: [{ ...input, monthlyRequests: -1 }] },
      { ...payload(), workloads: [{ ...input, monthlySavings: 999999 }] },
      { ...payload(), workloads: [{ ...input, modelId: "unknown" }] },
      { ...payload(), creationKey: "invalid" },
    ]) expect((await handler(request(body))).status).toBe(400);
    expect(limit).not.toHaveBeenCalled();
    expect((await handler(request({ ...payload(), junk: "x".repeat(40000) }))).status).toBe(413);
  });
  it("fails closed on limiter and database failures", async () => {
    expect((await createReportHandler(async () => null)(request(payload()))).status).toBe(503);
    const blocked = await createReportHandler(async () => ({ ...await allowed(), allowed: false, remaining: 0 }))(request(payload()));
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("Retry-After")).toBe("3600");
    mocks.from.mockImplementation(() => { throw new Error("database unavailable"); });
    expect((await createReportHandler(allowed)(request(payload()))).status).toBe(503);
  });
  it("deduplicates concurrent requests and rejects key reuse with different inputs", async () => {
    const rows = database();
    const handler = createReportHandler(allowed);
    const body = payload();
    const responses = await Promise.all([handler(request(body)), handler(request(body))]);
    const results = await Promise.all(responses.map((r) => r.json()));
    expect(results[0]).toEqual(results[1]);
    expect(rows.size).toBe(1);
    expect((await handler(request({ ...body, workloads: [{ ...input, monthlyRequests: 20000 }] }))).status).toBe(409);
  });
  it("serves the stored historical snapshot without recalculating or exposing extra fields", async () => {
    const rows = database();
    const response = await createReportHandler(allowed)(request(payload()));
    const { id } = await response.json();
    const row = [...rows.values()][0];
    row.created_at = "2026-12-19T12:00:00Z";
    const snapshot = row.optimization_snapshot as ReturnType<typeof makePublicSnapshot>;
    snapshot.pricingVersion = "catalog-2020-01-01";
    snapshot.totals.monthlySavings = 12;
    Object.assign(snapshot, { privateEmail: "private@example.com" });
    const result = await getPublicReport(id);
    expect(result?.snapshot.totals.monthlySavings).toBe(12);
    expect(result?.snapshot.pricingVersion).toBe("catalog-2020-01-01");
    expect(JSON.stringify(result)).not.toContain("private@example.com");
    expect(publicReportSchema.safeParse(result).success).toBe(true);
    expect(await getPublicReport("not-a-uuid")).toBeNull();
  });
  it("allows creation without email or authentication and excludes private engine fields", () => {
    const result = optimizeWorkloads([workload]);
    const snapshot = makePublicSnapshot(result);
    expect(reportRequestSchema.safeParse(payload()).success).toBe(true);
    expect(snapshot.workloads[0].input).toEqual(input);
    expect(snapshot.workloads[0]).not.toHaveProperty("explanation");
    expect(JSON.stringify(snapshot)).not.toContain(workload.id);
  });
  it("rejects invalid IDs before querying and handles missing or unsupported snapshots", async () => {
    const maybeSingle = vi.fn().mockResolvedValue({ data: null, error: null });
    mocks.from.mockReturnValue({ select: () => ({ eq: () => ({ abortSignal: () => ({ maybeSingle }) }) }) });
    expect(await getPublicReport("invalid")).toBeNull();
    expect(maybeSingle).not.toHaveBeenCalled();
    const id = randomUUID();
    expect(await getPublicReport(id)).toBeNull();
    const snapshot = makePublicSnapshot(optimizeWorkloads([workload]));
    maybeSingle.mockResolvedValueOnce({ data: {
      id, created_at: "2024-03-01T12:00:00Z", optimization_snapshot: snapshot, report_schema_version: 99,
    }, error: null });
    expect(await getPublicReport(id)).toBeNull();
  });
  it("fails safely on database errors and malformed stored snapshots", async () => {
    const id = randomUUID();
    const maybeSingle = vi.fn().mockResolvedValue({ data: null, error: { message: "private database detail" } });
    mocks.from.mockReturnValue({ select: () => ({ eq: () => ({ abortSignal: () => ({ maybeSingle }) }) }) });
    await expect(getPublicReport(id)).rejects.toThrow("Reports unavailable");
    maybeSingle.mockResolvedValue({ data: { id, created_at: "2024-03-01T12:00:00Z",
      optimization_snapshot: { format: "unknown" }, report_schema_version: 1 }, error: null });
    expect(await getPublicReport(id)).toBeNull();
  });
});

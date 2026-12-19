import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { assessUsage, createBudgetedGenerator, DAILY_MAX_MICROUSD, estimateMaximumCost, readBudgetLimit, textCost } from "./budget";
import { createIntakeHandler } from "./handler";

vi.mock("../../security/rate-limit", () => ({ consumeRateLimit: vi.fn() }));

const config = { apiKey: "test", model: "gemini-3.1-flash-lite" };
const signal = new AbortController().signal;
const id = "123e4567-e89b-42d3-a456-426614174000";
const reset = "2026-12-20T00:00:00Z";
const usage = { promptTokenCount: 100, candidatesTokenCount: 10, thoughtsTokenCount: 2, totalTokenCount: 112 };

function fixture() {
  const store = {
    reserve: vi.fn(async () => ({ status: "reserved" as const, reservation_id: id, remaining_microusd: 1, reset_at: reset })),
    reconcile: vi.fn(async (_id: string, actual: number | null, error: boolean) => ({
      status: actual === null ? "uncertain" as const : "confirmed" as const, accounting_error: error,
    })),
  };
  const generate = vi.fn(async () => ({ text: "result", usage }));
  return { store, generate, run: createBudgetedGenerator(store, generate, () => DAILY_MAX_MICROUSD) };
}

describe("conservative Gemini accounting", () => {
  it("bounds all text input and output, including thinking, at paid rates", () => {
    expect(estimateMaximumCost(config.model, "short")).toBe(274432);
    expect(estimateMaximumCost(config.model, "x".repeat(4000))).toBe(274432);
    expect(textCost(1, 0)).toBe(1);
    expect(textCost(3, 1)).toBe(3);
    expect(assessUsage(usage)).toEqual({ actual: 43, accountingError: false });
  });
  it("rejects unsupported models, invalid limits and unsafe numbers", () => {
    expect(() => estimateMaximumCost("other", "test")).toThrow();
    expect(() => estimateMaximumCost(config.model, "x".repeat(4001))).toThrow();
    expect(readBudgetLimit(undefined)).toBe(5000000);
    expect(readBudgetLimit("123")).toBe(123);
    for (const value of ["", "0", "-1", "5000001", "1.5", "1e6", " 10"]) {
      expect(() => readBudgetLimit(value)).toThrow();
    }
    expect(() => textCost(-1, 0)).toThrow();
    expect(() => textCost(Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER)).toThrow();
  });
  it("retains unknown usage and flags inconsistent or unpriced usage", () => {
    expect(assessUsage(undefined)).toEqual({ actual: null, accountingError: false });
    for (const patch of [{ totalTokenCount: 1 }, { toolUsePromptTokenCount: 1 },
      { promptTokensDetails: [{ modality: "AUDIO", tokenCount: 100 }] }, { serviceTier: "priority" },
      { cachedContentTokenCount: 101 }, { promptTokenCount: -1 }, { newBillableTokens: 5 },
      { promptTokensDetails: [{ modality: "TEXT", tokenCount: 50 }] },
      { toolUsePromptTokensDetails: [{ modality: "TEXT", tokenCount: 1 }] }]) {
      expect(assessUsage({ ...usage, ...patch })).toEqual({ actual: null, accountingError: true });
    }
    expect(assessUsage({ promptTokenCount: 1048577, candidatesTokenCount: 0, totalTokenCount: 1048577 }))
      .toEqual({ actual: 262145, accountingError: true });
  });
  it("reserves before generating and reconciles actual usage", async () => {
    const { store, generate, run } = fixture();
    await expect(run("test", config, signal)).resolves.toBe("result");
    expect(store.reserve).toHaveBeenCalledWith(274432, 5000000);
    expect(generate).toHaveBeenCalledTimes(1);
    expect(store.reconcile).toHaveBeenCalledExactlyOnceWith(id, 43, false);
  });
  it("does not generate when exhausted or the database is unavailable", async () => {
    const { store, generate, run } = fixture();
    store.reserve.mockRejectedValueOnce(new Error("offline"));
    await expect(run("test", config, signal)).rejects.toMatchObject({ code: "BUDGET_UNAVAILABLE" });
    const exhausted = createBudgetedGenerator({
      ...store, reserve: async () => ({ status: "exhausted", reservation_id: null, remaining_microusd: 0, reset_at: reset }),
    }, generate, () => 1);
    await expect(exhausted("test", config, signal)).rejects.toMatchObject({ code: "BUDGET_EXHAUSTED", status: 429 });
    expect(generate).not.toHaveBeenCalled();
  });
  it("handles exact boundaries and concurrent reservation rejection in a store simulation", async () => {
    let held = 0;
    const { generate, store } = fixture();
    const run = createBudgetedGenerator({ ...store, reserve: async (maximum, limit) => {
      if (held + maximum > limit) return { status: "exhausted", reservation_id: null, remaining_microusd: limit - held, reset_at: reset };
      held += maximum;
      return { status: "reserved", reservation_id: id, remaining_microusd: limit - held, reset_at: reset };
    } }, generate, () => 274432 * 2);
    const results = await Promise.allSettled(Array.from({ length: 5 }, () => run("test", config, signal)));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(2);
    expect(generate).toHaveBeenCalledTimes(2);
    expect(held).toBe(274432 * 2);
  });
  it("keeps reservations for missing usage, timeouts and ambiguous failures", async () => {
    const { store, generate, run } = fixture();
    generate.mockResolvedValueOnce({ text: "result", usage: undefined as unknown as typeof usage });
    await expect(run("test", config, signal)).resolves.toBe("result");
    expect(store.reconcile).toHaveBeenLastCalledWith(id, null, false);
    for (const error of [new DOMException("timeout", "TimeoutError"), new Error("network")]) {
      generate.mockRejectedValueOnce(error);
      await expect(run("test", config, signal)).rejects.toBe(error);
      expect(store.reconcile).toHaveBeenLastCalledWith(id, null, false);
    }
  });
  it("fails closed on reconciliation failure and accounting errors", async () => {
    const { store, run } = fixture();
    store.reconcile.mockRejectedValueOnce(new Error("offline"));
    await expect(run("test", config, signal)).rejects.toMatchObject({ code: "BUDGET_UNAVAILABLE" });
    store.reconcile.mockResolvedValueOnce({ status: "confirmed", accounting_error: true });
    await expect(run("test", config, signal)).rejects.toMatchObject({ code: "BUDGET_UNAVAILABLE" });
  });
  it("returns a typed budget error without invoking Gemini through the route", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("GEMINI_INTAKE_ENABLED", "true");
    vi.stubEnv("GEMINI_API_KEY", "test");
    vi.stubEnv("GEMINI_MODEL", config.model);
    const { store, generate } = fixture();
    const run = createBudgetedGenerator({ ...store, reserve: async () => ({
      status: "exhausted", reservation_id: null, remaining_microusd: 0, reset_at: reset,
    }) }, generate, () => 1);
    try {
      const handler = createIntakeHandler(run, async () => ({
        allowed: true, remaining: 4, resetAt: reset, retryAfterSeconds: 600,
      }));
      const response = await handler(new Request("http://localhost:3000/api/intake", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ description: "test" }),
      }));
      expect(response.status).toBe(429);
      expect(response.headers.get("Retry-After")).toBeTruthy();
      expect((await response.json()).error.code).toBe("BUDGET_EXHAUSTED");
      expect(generate).not.toHaveBeenCalled();
    } finally { vi.unstubAllEnvs(); }
  });
});

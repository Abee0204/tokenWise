import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  generate: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("../../supabase/server", () => ({ getSupabaseAdmin: () => ({ rpc: mocks.rpc }) }));
vi.mock("../../security/rate-limit", () => ({
  consumeRateLimit: async () => ({ allowed: true, remaining: 4, resetAt: "2026-12-19T00:10:00Z", retryAfterSeconds: 600 }),
}));
vi.mock("./gemini", async (importOriginal) => ({
  ...await importOriginal<typeof import("./gemini")>(),
  generateGeminiResponse: mocks.generate,
}));

import { createIntakeHandler } from "./handler";

function request() {
  return new Request("http://localhost:3000/api/intake", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ description: "A chatbot" }),
  });
}

function enable() {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("GEMINI_INTAKE_ENABLED", "true");
  vi.stubEnv("GEMINI_API_KEY", "test");
  vi.stubEnv("GEMINI_MODEL", "gemini-3.1-flash-lite");
  vi.stubEnv("GEMINI_DAILY_BUDGET_MICROUSD", "5000000");
}

afterEach(() => { vi.resetAllMocks(); vi.unstubAllEnvs(); });

describe("budgeted intake route", () => {
  it("fails closed when the reservation RPC fails", async () => {
    enable();
    mocks.rpc.mockReturnValue({ abortSignal: async () => ({ data: null, error: { message: "offline" } }) });
    const response = await createIntakeHandler()(request());
    expect(response.status).toBe(503);
    expect((await response.json()).error.code).toBe("BUDGET_UNAVAILABLE");
    expect(mocks.rpc).toHaveBeenCalledWith("reserve_llm_budget", {
      p_max_microusd: 274432, p_limit_microusd: 5000000,
    });
    expect(mocks.generate).not.toHaveBeenCalled();
  });
  it("reconciles usage before validating the generated JSON", async () => {
    enable();
    const id = "123e4567-e89b-42d3-a456-426614174000";
    mocks.rpc
      .mockReturnValueOnce({ abortSignal: async () => ({ data: [{ status: "reserved", reservation_id: id,
        remaining_microusd: 100, reset_at: "2026-12-20T00:00:00+00:00" }], error: null }) })
      .mockReturnValueOnce({ abortSignal: async () => ({ data: [{ status: "confirmed", accounting_error: false }], error: null }) });
    mocks.generate.mockResolvedValue({ text: "invalid JSON", usage: {
      promptTokenCount: 100, candidatesTokenCount: 10, thoughtsTokenCount: 2, totalTokenCount: 112,
    } });
    const response = await createIntakeHandler()(request());
    expect(response.status).toBe(502);
    expect((await response.json()).error.code).toBe("INVALID_RESPONSE");
    expect(mocks.generate).toHaveBeenCalledTimes(1);
    expect(mocks.rpc).toHaveBeenLastCalledWith("reconcile_llm_budget", {
      p_reservation_id: id, p_actual_microusd: 43, p_accounting_error: false,
    });
  });
});

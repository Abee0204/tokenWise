import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), generate: vi.fn(), limit: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("../../supabase/server", async (original) => ({
  ...await original<typeof import("../../supabase/server")>(),
  getSupabaseAdmin: () => ({ rpc: mocks.rpc }),
}));
vi.mock("../../security/rate-limit", () => ({ consumeRateLimit: mocks.limit }));
vi.mock("./gemini", async (original) => ({
  ...await original<typeof import("./gemini")>(), generateGeminiResponse: mocks.generate,
}));

import { createIntakeHandler } from "./handler";
import { allowsSameOriginPost } from "../../security/request-origin";
import { emailConfiguration } from "../email/delivery";

const origin = "https://tokenwise.example";
function enable() {
  for (const [key, value] of Object.entries({
    NODE_ENV: "production", VERCEL: "1", VERCEL_ENV: "production", GEMINI_INTAKE_ENABLED: "true", GEMINI_PRODUCTION_ENABLED: "true",
    GEMINI_API_KEY: "test-only", GEMINI_MODEL: "gemini-3.1-flash-lite", GEMINI_DAILY_BUDGET_MICROUSD: "1000000",
    SUPABASE_URL: "https://example.supabase.co", SUPABASE_SECRET_KEY: "test-only",
    RATE_LIMIT_SECRET: "a".repeat(32), TOKENWISE_PUBLIC_URL: origin,
  })) vi.stubEnv(key, value);
}
function request(headers: Record<string, string> = {}) {
  return new Request(origin + "/api/intake", { method: "POST",
    headers: { "content-type": "application/json", origin, ...headers }, body: JSON.stringify({ description: "A chatbot" }) });
}
afterEach(() => { vi.unstubAllEnvs(); vi.resetAllMocks(); });

describe("production security gates", () => {
  it("requires explicit activation and complete production configuration", async () => {
    enable();
    for (const [key, value] of [["GEMINI_INTAKE_ENABLED", "false"], ["GEMINI_PRODUCTION_ENABLED", "false"],
      ["VERCEL", ""], ["VERCEL_ENV", "preview"], ["TOKENWISE_PUBLIC_URL", "http://tokenwise.example"], ["SUPABASE_URL", ""],
      ["RATE_LIMIT_SECRET", "short"], ["GEMINI_DAILY_BUDGET_MICROUSD", ""], ["GEMINI_MODEL", ""]]) {
      const previous = process.env[key] ?? "";
      vi.stubEnv(key, value);
      expect((await createIntakeHandler()(request())).status).toBe(404);
      vi.stubEnv(key, previous);
    }
    expect(mocks.generate).not.toHaveBeenCalled();
  });

  it("requires rate limiting and a reservation before production generation", async () => {
    enable();
    const bypass = vi.fn();
    mocks.limit.mockResolvedValueOnce(null).mockResolvedValue({ allowed: true, remaining: 4, resetAt: "2099-01-01T00:00:00Z", retryAfterSeconds: 600 });
    const handler = createIntakeHandler(bypass);
    expect((await handler(request())).status).toBe(503);
    expect(mocks.rpc).not.toHaveBeenCalled();
    mocks.rpc.mockReturnValueOnce({ abortSignal: async () => ({ data: null, error: {} }) });
    expect((await handler(request())).status).toBe(503);
    expect(mocks.generate).not.toHaveBeenCalled();
    const id = "123e4567-e89b-42d3-a456-426614174000";
    mocks.rpc.mockReturnValueOnce({ abortSignal: async () => ({ data: [{ status: "reserved", reservation_id: id,
      remaining_microusd: 725568, reset_at: "2099-01-01T00:00:00Z" }], error: null }) })
      .mockReturnValueOnce({ abortSignal: async () => ({ data: [{ status: "confirmed", accounting_error: false }], error: null }) });
    mocks.generate.mockResolvedValue({ text: "invalid JSON", usage: { promptTokenCount: 10, candidatesTokenCount: 2, totalTokenCount: 12 } });
    expect((await handler(request())).status).toBe(502);
    expect(mocks.rpc.mock.calls[1][0]).toBe("reserve_llm_budget");
    expect(mocks.rpc.mock.invocationCallOrder[1]).toBeLessThan(mocks.generate.mock.invocationCallOrder[0]);
    expect(mocks.rpc.mock.calls[2][0]).toBe("reconcile_llm_budget");
    expect(bypass).not.toHaveBeenCalled();
  });

  it("rejects untrusted browser origins and invalid sender configuration", async () => {
    enable();
    expect(allowsSameOriginPost(request({ origin }))).toBe(true);
    expect(allowsSameOriginPost(request({ origin: "https://evil.example", host: "evil.example" }))).toBe(false);
    expect(allowsSameOriginPost(request({ origin: "http://tokenwise.example" }))).toBe(false);
    expect(allowsSameOriginPost(request({ origin: "https://evil.example" }))).toBe(false);
    expect(allowsSameOriginPost(request({ origin: "null" }))).toBe(false);
    expect(allowsSameOriginPost(request({ "sec-fetch-site": "same-site" }))).toBe(false);
    expect((await createIntakeHandler()(request({ origin: "https://evil.example" }))).status).toBe(404);
    const env = { NODE_ENV: "production", VERCEL: "1", VERCEL_ENV: "production", RESEND_ENABLED: "true", RESEND_API_KEY: "re_test",
      RESEND_FROM_EMAIL: "reports@example.com", RESEND_SENDER_VERIFIED: "true" };
    expect(emailConfiguration(env).kind).toBe("ready");
    expect(emailConfiguration({ ...env, RESEND_SENDER_VERIFIED: "false" }).kind).toBe("invalid");
    expect(emailConfiguration({ ...env, VERCEL_ENV: "preview" }).kind).toBe("invalid");
    expect(emailConfiguration({ ...env, RESEND_FROM_EMAIL: "onboarding@resend.dev" }).kind).toBe("invalid");
    expect(emailConfiguration({ ...env, RESEND_ENABLED: "false" }).kind).toBe("disabled");
  });

  it("rejects invalid budgets and unsupported models before any provider call", async () => {
    enable();
    const handler = createIntakeHandler();
    vi.stubEnv("GEMINI_DAILY_BUDGET_MICROUSD", "5000001");
    expect((await handler(request())).status).toBe(503);
    vi.stubEnv("GEMINI_DAILY_BUDGET_MICROUSD", "1000000");
    vi.stubEnv("GEMINI_MODEL", "unsupported");
    expect((await handler(request())).status).toBe(503);
    expect(mocks.limit).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.generate).not.toHaveBeenCalled();
  });

  it("keeps an uncertain reservation and offers manual entry on provider failure", async () => {
    enable();
    const id = "123e4567-e89b-42d3-a456-426614174000";
    mocks.limit.mockResolvedValue({ allowed: true, remaining: 4, resetAt: "2099-01-01T00:00:00Z", retryAfterSeconds: 600 });
    mocks.rpc.mockReturnValueOnce({ abortSignal: async () => ({ data: [{ status: "reserved", reservation_id: id,
      remaining_microusd: 725568, reset_at: "2099-01-01T00:00:00Z" }], error: null }) })
      .mockReturnValueOnce({ abortSignal: async () => ({ data: [{ status: "uncertain", accounting_error: false }], error: null }) });
    mocks.generate.mockRejectedValue(new Error("private provider details"));
    const response = await createIntakeHandler()(request());
    expect(response.status).toBe(502);
    expect(await response.text()).toContain("manual input");
    expect(mocks.rpc).toHaveBeenLastCalledWith("reconcile_llm_budget", {
      p_reservation_id: id, p_actual_microusd: null, p_accounting_error: false,
    });
    expect(mocks.generate).toHaveBeenCalledOnce();
  });
});

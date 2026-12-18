import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getClient: vi.fn(), rpc: vi.fn(), abort: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("../supabase/server", () => ({ getSupabaseAdmin: mocks.getClient }));

import { consumeRateLimit, hashIp, normalizeIp, RATE_LIMIT_POLICIES, resolveClientIp } from "./rate-limit";

const secret = "a".repeat(32);
const env = { VERCEL: "1", RATE_LIMIT_SECRET: secret };
const request = (ip?: string, extra: Record<string, string> = {}) => new Request("http://localhost:3000/api/intake", {
  headers: { ...(ip ? { "x-vercel-forwarded-for": ip } : {}), ...extra },
});

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getClient.mockReturnValue({ rpc: mocks.rpc });
  mocks.rpc.mockReturnValue({ abortSignal: mocks.abort });
});

describe("client identity", () => {
  it("normalizes addresses and hashes equivalent forms consistently", () => {
    expect(normalizeIp("2001:0db8:0:0:0:0:0:1")).toBe("2001:db8::1");
    expect(normalizeIp("::ffff:192.0.2.1")).toBe("192.0.2.1");
    expect(hashIp("::ffff:192.0.2.1", secret)).toBe(hashIp("192.0.2.1", secret));
    expect(hashIp("192.0.2.2", secret)).not.toBe(hashIp("192.0.2.1", secret));
    expect(hashIp("192.0.2.1", "short")).toBeNull();
  });
  it("rejects missing, malformed and spoofed forwarding chains", () => {
    expect(resolveClientIp(request(undefined, { "x-forwarded-for": "192.0.2.1" }), env)).toBeNull();
    for (const ip of ["garbage", "192.0.2.1, 192.0.2.2", "fe80::1%eth0", "127.1"]) {
      expect(resolveClientIp(request(ip), env)).toBeNull();
    }
    expect(resolveClientIp(request("192.0.2.1", { "x-forwarded-for": "192.0.2.2" }), env)).toBe("192.0.2.1");
  });
  it("ignores all forwarding headers for loopback development", () => {
    expect(resolveClientIp(request("192.0.2.1", { "x-forwarded-for": "192.0.2.2" }), { NODE_ENV: "development" })).toBe("127.0.0.1");
    expect(resolveClientIp(new Request("https://example.com"), { NODE_ENV: "development" })).toBeNull();
    expect(resolveClientIp(request("192.0.2.1"), { NODE_ENV: "production" })).toBeNull();
  });
});

describe("persistent rate limit adapter", () => {
  it("uses separate policies and hashed identities in the RPC", async () => {
    mocks.abort.mockResolvedValue({ data: [{ allowed: true, remaining: 4, reset_at: "2026-12-18T12:10:00Z", retry_after_seconds: 60 }], error: null });
    expect(RATE_LIMIT_POLICIES).toEqual({
      gemini_intake: { limit: 5, windowSeconds: 600 }, lead_capture: { limit: 3, windowSeconds: 3600 },
      report_creation: { limit: 10, windowSeconds: 3600 },
    });
    expect(await consumeRateLimit(request("192.0.2.1"), "gemini_intake", env)).toMatchObject({ allowed: true, remaining: 4 });
    await consumeRateLimit(request("192.0.2.2"), "report_creation", env);
    expect(mocks.rpc).toHaveBeenNthCalledWith(1, "consume_rate_limit", { p_scope: "gemini_intake", p_ip_hash: hashIp("192.0.2.1", secret) });
    expect(mocks.rpc).toHaveBeenNthCalledWith(2, "consume_rate_limit", { p_scope: "report_creation", p_ip_hash: hashIp("192.0.2.2", secret) });
  });
  it("accepts database window decisions, including denial and a new window", async () => {
    mocks.abort
      .mockResolvedValueOnce({ data: [{ allowed: false, remaining: 0, reset_at: "2026-12-18T12:10:00Z", retry_after_seconds: 1 }], error: null })
      .mockResolvedValueOnce({ data: [{ allowed: true, remaining: 4, reset_at: "2026-12-18T12:20:00Z", retry_after_seconds: 600 }], error: null });
    expect(await consumeRateLimit(request("192.0.2.1"), "gemini_intake", env)).toMatchObject({ allowed: false, retryAfterSeconds: 1 });
    expect(await consumeRateLimit(request("192.0.2.1"), "gemini_intake", env)).toMatchObject({ allowed: true, remaining: 4 });
  });
  it("fails closed on missing identity, configuration, RPC errors and malformed responses", async () => {
    expect(await consumeRateLimit(request(), "gemini_intake", env)).toBeNull();
    expect(await consumeRateLimit(request("192.0.2.1"), "gemini_intake", { ...env, RATE_LIMIT_SECRET: "" })).toBeNull();
    expect(mocks.rpc).not.toHaveBeenCalled();
    mocks.getClient.mockReturnValueOnce(null);
    expect(await consumeRateLimit(request("192.0.2.1"), "gemini_intake", env)).toBeNull();
    mocks.abort.mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ data: null, error: { message: "private" } })
      .mockResolvedValueOnce({ data: [{ allowed: true, remaining: 999, reset_at: "bad", retry_after_seconds: 0 }], error: null });
    for (let i = 0; i < 3; i++) expect(await consumeRateLimit(request("192.0.2.1"), "gemini_intake", env)).toBeNull();
  });
});

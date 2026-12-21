import { afterEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ resend: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("../../supabase/server", () => ({ getSupabaseAdmin: () => null }));
vi.mock("resend", () => ({ Resend: class { emails = { send: mocks.resend }; } }));
import { optimizeWorkloads } from "../engine";
import type { WorkloadInput } from "../types";
import { createReportDelivery, emailConfiguration, type EmailStore } from "./delivery";

const env = {
  EMAIL_PROVIDER: "brevo", BREVO_ENABLED: "true", BREVO_API_KEY: "test_brevo_key",
  BREVO_SENDER_EMAIL: "sender@example.com", BREVO_SENDER_NAME: "TokenWise",
  NODE_ENV: "production", VERCEL: "1", VERCEL_ENV: "production", BREVO_SENDER_VERIFIED: "true",
  RESEND_ENABLED: "true", RESEND_API_KEY: "re_test", RESEND_FROM_EMAIL: "reports@example.com",
  RESEND_SENDER_VERIFIED: "true",
};
const workload: WorkloadInput = {
  id: "test", providerId: "openai", modelId: "openai:gpt-6.3-astra",
  monthlyRequests: 10000, averageInputTokens: 1000, averageOutputTokens: 500,
  taskType: "Chat", qualityRequirement: "Cheapest that works", repeatedPrefixPercent: 0, batchEligiblePercent: 0,
};
const snapshot = { workloads: [workload], result: optimizeWorkloads([workload]) };
const url = "https://token-wise-six.vercel.app/reports/123e4567-e89b-42d3-a456-426614174000";
function storage() {
  let state: Awaited<ReturnType<EmailStore["status"]>> = "pending";
  const store: EmailStore = {
    claim: vi.fn(async () => { if (state !== "pending") return false; state = "sending"; return true; }),
    status: vi.fn(async () => state),
    finish: vi.fn(async (_id, status) => { state = status; }),
  };
  return store;
}
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });

describe("Brevo transactional delivery", () => {
  it("requires explicit selection, enablement and production sender verification", () => {
    expect(emailConfiguration(env)).toMatchObject({ kind: "ready", provider: "brevo" });
    expect(emailConfiguration({ ...env, BREVO_ENABLED: "false" }).kind).toBe("disabled");
    for (const change of [{ BREVO_API_KEY: "" }, { BREVO_SENDER_EMAIL: "bad" },
      { BREVO_SENDER_NAME: "" }, { BREVO_SENDER_VERIFIED: "false" }, { VERCEL_ENV: "preview" },
      { EMAIL_PROVIDER: "unknown" }]) {
      expect(emailConfiguration({ ...env, ...change }).kind).toBe("invalid");
    }
    expect(emailConfiguration({ ...env, EMAIL_PROVIDER: "resend" })).toMatchObject({ kind: "ready", provider: "resend" });
    expect(emailConfiguration({ ...env, EMAIL_PROVIDER: undefined })).toMatchObject({ kind: "ready", provider: "resend" });
  });

  it("sends one branded message with the consented link under concurrent claims", async () => {
    const fetchMock = vi.fn(async () => Response.json({ messageId: "<message-id>" }, { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);
    const store = storage();
    const deliver = createReportDelivery(store, undefined, env);
    const outcomes = await Promise.all([deliver("id", "recipient@example.com", snapshot, url),
      deliver("id", "recipient@example.com", snapshot, url)]);
    expect(outcomes).toContain("accepted");
    expect(fetchMock).toHaveBeenCalledOnce();
    const [endpoint, options] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(endpoint).toBe("https://api.brevo.com/v3/smtp/email");
    const body = JSON.parse(String(options.body));
    expect(body.sender).toEqual({ email: env.BREVO_SENDER_EMAIL, name: "TokenWise" });
    expect(body.to).toEqual([{ email: "recipient@example.com" }]);
    expect(body.htmlContent).toContain(url);
    expect(body.textContent).toContain(url);
    expect(body.textContent).toContain("$280.00");
    expect(store.finish).toHaveBeenCalledWith("id", "accepted", "<message-id>");
    expect(mocks.resend).not.toHaveBeenCalled();
  });

  it("records definite rejection without fallback or retry", async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 403 }));
    vi.stubGlobal("fetch", fetchMock);
    const store = storage();
    const deliver = createReportDelivery(store, undefined, env);
    expect(await deliver("id", "recipient@example.com", snapshot)).toBe("failed");
    expect(await deliver("id", "recipient@example.com", snapshot)).toBe("failed");
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(mocks.resend).not.toHaveBeenCalled();
  });

  it("retains uncertainty after timeout or an incomplete success response", async () => {
    for (const response of [() => Promise.reject(new Error("timeout")),
      async () => Response.json({}, { status: 201 }), async () => new Response(null, { status: 503 })]) {
      const fetchMock = vi.fn(response);
      vi.stubGlobal("fetch", fetchMock);
      const store = storage();
      const deliver = createReportDelivery(store, undefined, env);
      expect(await deliver("id", "recipient@example.com", snapshot)).toBe("uncertain");
      expect(await deliver("id", "recipient@example.com", snapshot)).toBe("uncertain");
      expect(fetchMock).toHaveBeenCalledOnce();
      expect(mocks.resend).not.toHaveBeenCalled();
    }
  });

  it("never sends if disabled or if acceptance cannot be recorded twice", async () => {
    const fetchMock = vi.fn(async () => Response.json({ messageId: "<id>" }, { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);
    const store = storage();
    expect(await createReportDelivery(store, undefined, { ...env, BREVO_ENABLED: "false" })(
      "id", "recipient@example.com", snapshot)).toBe("pending");
    expect(fetchMock).not.toHaveBeenCalled();
    store.finish = vi.fn(async () => { throw new Error("unavailable"); });
    const deliver = createReportDelivery(store, undefined, env);
    expect(await deliver("id", "recipient@example.com", snapshot)).toBe("uncertain");
    expect(await deliver("id", "recipient@example.com", snapshot)).toBe("uncertain");
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(mocks.resend).not.toHaveBeenCalled();
  });
});

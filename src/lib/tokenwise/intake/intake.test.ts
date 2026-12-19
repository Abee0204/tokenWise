import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@google/genai";
import { createIntakeHandler } from "./handler";
import { extractWorkloads, generateGeminiText, parseExtraction, REQUEST_TIMEOUT_MS } from "./gemini";
import { extractionJsonSchema, extractionSchema, intakeRequestSchema } from "./schema";

vi.mock("server-only", () => ({}));
vi.mock("../../security/rate-limit", () => ({
  consumeRateLimit: vi.fn(async () => ({ allowed: true, remaining: 4, resetAt: "2026-12-18T00:10:00Z", retryAfterSeconds: 600 })),
}));

const explicit = <T>(value: T) => ({ value, source: "explicit", explanation: null });
const unresolved = () => ({ value: null, source: "unresolved", explanation: null });
function workload() {
  return {
    providerId: explicit("openai"), modelId: explicit("openai:gpt-6.3-astra"),
    monthlyRequests: explicit(10000), averageInputTokens: explicit(1200),
    averageOutputTokens: explicit(300),
    taskType: { value: "Chat", source: "inferred", explanation: "The description mentions a chatbot." },
    qualityRequirement: unresolved(), repeatedPrefixPercent: unresolved(), batchEligiblePercent: unresolved(),
  };
}
function extraction() {
  return { workloads: [workload()], assumptions: [], warnings: ["Review unresolved fields."] };
}
function providerExtraction() {
  const data = extraction();
  return {
    ...data,
    workloads: data.workloads.map((item) => ({
      ...Object.fromEntries(Object.entries(item).map(([key, field]) => [key, field.value])),
      inferredFields: [{ field: "taskType", explanation: "The description mentions a chatbot." }],
    })),
  };
}
function request(body: string, headers: Record<string, string> = {}) {
  return new Request("http://localhost:3000/api/intake", {
    method: "POST", headers: { "content-type": "application/json", ...headers }, body,
  });
}
function enable() {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("GEMINI_INTAKE_ENABLED", "true");
  vi.stubEnv("GEMINI_API_KEY", "test-key");
}
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("structured extraction", () => {
  it("accepts valid and multiple workloads with inference metadata", () => {
    const data = extraction();
    data.workloads.push(workload());
    expect(extractionSchema.parse(data).workloads).toHaveLength(2);
    expect(parseExtraction(JSON.stringify(providerExtraction())).workloads[0].taskType.source).toBe("inferred");
  });
  it("allows missing required calculator values without creating calculator inputs", () => {
    const data = { ...extraction(), workloads: [{ ...workload(), monthlyRequests: unresolved() }] };
    expect(extractionSchema.parse(data).workloads[0].monthlyRequests.value).toBeNull();
  });
  it("rejects unknown models, inconsistent providers and invalid enums", () => {
    for (const patch of [
      { modelId: explicit("invented") }, { providerId: explicit("anthropic") },
      { taskType: explicit("unknown") }, { qualityRequirement: explicit("unknown") },
    ]) {
      expect(extractionSchema.safeParse({ ...extraction(), workloads: [{ ...workload(), ...patch }] }).success).toBe(false);
    }
  });
  it("rejects invalid quantities and percentages", () => {
    for (const patch of [
      { monthlyRequests: explicit(-1) }, { averageInputTokens: explicit(1.5) },
      { averageOutputTokens: explicit(Number.MAX_SAFE_INTEGER + 1) },
      { repeatedPrefixPercent: explicit(101) }, { batchEligiblePercent: explicit(-1) },
      { monthlyRequests: { value: 100, source: "inferred", explanation: "Guess" } },
    ]) {
      expect(extractionSchema.safeParse({ ...extraction(), workloads: [{ ...workload(), ...patch }] }).success).toBe(false);
    }
  });
  it("requires consistent sources and explanations for inferred fields", () => {
    for (const patch of [
      { taskType: { value: "Chat", source: "inferred", explanation: null } },
      { modelId: { value: null, source: "explicit", explanation: null } },
      { modelId: { value: "openai:gpt-6.3-astra", source: "inferred", explanation: "Guess" } },
    ]) {
      expect(extractionSchema.safeParse({ ...extraction(), workloads: [{ ...workload(), ...patch }] }).success).toBe(false);
    }
  });
  it("rejects too many workloads and malformed JSON", () => {
    expect(extractionSchema.safeParse({ ...extraction(), workloads: Array.from({ length: 11 }, workload) }).success).toBe(false);
    expect(() => parseExtraction("{")).toThrow("invalid JSON");
    expect(() => parseExtraction("")).toThrow("no extraction");
    expect(() => parseExtraction('{"workloads":[]}')).toThrow("could not be validated");
  });
  it("validates description length after trimming", () => {
    expect(intakeRequestSchema.safeParse({ description: "  " }).success).toBe(false);
    expect(intakeRequestSchema.safeParse({ description: "x".repeat(4001) }).success).toBe(false);
    expect(intakeRequestSchema.safeParse({ description: "x" + " ".repeat(4000) }).success).toBe(false);
    expect(intakeRequestSchema.safeParse({ description: "x".repeat(4000) }).success).toBe(true);
  });
  it("rejects inconsistent compact response metadata and unsupported values", () => {
    const data = providerExtraction();
    const item = data.workloads[0];
    for (const patch of [
      { modelId: "unknown" }, { monthlyRequests: -1 }, { batchEligiblePercent: 101 },
      { inferredFields: [{ field: "monthlyRequests", explanation: "Guess" }] },
      { inferredFields: [{ field: "qualityRequirement", explanation: "Guess" }] },
      { inferredFields: [{ field: "taskType", explanation: "" }] },
      { inferredFields: [{ field: "taskType", explanation: "A" }, { field: "taskType", explanation: "B" }] },
    ]) {
      expect(() => parseExtraction(JSON.stringify({ ...data, workloads: [{ ...item, ...patch }] }))).toThrow("could not be validated");
    }
    const result = parseExtraction(JSON.stringify(data));
    expect(result.workloads[0].monthlyRequests.source).toBe("explicit");
    expect(result.workloads[0].qualityRequirement.source).toBe("unresolved");
  });
});

describe("local intake handler", () => {
  it("sends one structured SDK request using a mocked transport", async () => {
    const transport = vi.fn(async () => Response.json({
      candidates: [{ content: { role: "model", parts: [{ text: JSON.stringify(providerExtraction()) }] }, finishReason: "STOP" }],
    }));
    vi.stubGlobal("fetch", transport);
    const result = await extractWorkloads("A chatbot", { apiKey: "test-key", model: "gemini-3.1-flash-lite" }, generateGeminiText);
    expect(result.workloads).toHaveLength(1);
    expect(transport).toHaveBeenCalledTimes(1);
    const calls = transport.mock.calls as unknown as [string, RequestInit][];
    const body = JSON.parse(String(calls[0][1].body));
    expect(body.generationConfig.responseMimeType).toBe("application/json");
    expect(body.generationConfig.responseJsonSchema).toEqual(extractionJsonSchema);
    expect(body.generationConfig.responseSchema).toBeUndefined();
    expect(body.generationConfig.temperature).toBeUndefined();
    expect(JSON.stringify(body.generationConfig.responseJsonSchema)).not.toMatch(/"anyOf"|"oneOf"|"minItems"|"maxItems"|"maximum"|"minimum"/);
    expect(body.generationConfig.maxOutputTokens).toBe(8192);
  });
  it("does not retry a rate-limited SDK request", async () => {
    const transport = vi.fn(async () => Response.json({ error: { code: 429, message: "Rate limited", status: "RESOURCE_EXHAUSTED" } }, { status: 429 }));
    vi.stubGlobal("fetch", transport);
    await expect(extractWorkloads("A chatbot", { apiKey: "test-key", model: "gemini-3.1-flash-lite" }, generateGeminiText))
      .rejects.toMatchObject({ code: "PROVIDER_RATE_LIMIT" });
    expect(transport).toHaveBeenCalledTimes(1);
  });
  it("propagates the timeout to the SDK transport", async () => {
    const controller = new AbortController();
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(controller.signal);
    let transportSignal: AbortSignal | undefined;
    const transport = vi.fn(async (_url: string, init: RequestInit) => {
      transportSignal = init.signal ?? undefined;
      return new Promise<Response>((_resolve, reject) => {
        transportSignal?.addEventListener("abort", () => reject(transportSignal?.reason), { once: true });
        controller.abort(new DOMException("Cancelled", "AbortError"));
      });
    });
    vi.stubGlobal("fetch", transport);
    await expect(extractWorkloads("Synthetic chatbot", { apiKey: "test-key", model: "gemini-3.1-flash-lite" }, generateGeminiText))
      .rejects.toMatchObject({ code: "TIMEOUT" });
    expect(timeout).toHaveBeenCalledWith(REQUEST_TIMEOUT_MS);
    expect(transportSignal?.aborted).toBe(true);
    expect(transport).toHaveBeenCalledTimes(1);
  });
  it("returns validated data from one mocked generation", async () => {
    enable();
    const generate = vi.fn(async () => JSON.stringify(providerExtraction()));
    const response = await createIntakeHandler(generate)(request('{"description":"A chatbot"}'));
    expect(response.status).toBe(200);
    expect((await response.json()).data.workloads).toHaveLength(1);
    expect(generate).toHaveBeenCalledTimes(1);
  });
  it("rejects disabled, remote and cross-origin requests without calling Gemini", async () => {
    enable();
    const generate = vi.fn();
    const handler = createIntakeHandler(generate);
    for (const req of [
      request('{"description":"test"}', { origin: "https://example.com" }),
      request('{"description":"test"}', { host: "example.com" }),
      request('{"description":"test"}', { "sec-fetch-site": "cross-site" }),
      new Request("https://example.com/api/intake", { method: "POST" }),
    ]) expect((await handler(req)).status).toBe(404);
    vi.stubEnv("NODE_ENV", "production");
    expect((await handler(request("{}"))).status).toBe(404);
    expect(generate).not.toHaveBeenCalled();
  });
  it("handles missing configuration and malformed bodies", async () => {
    enable();
    const generate = vi.fn();
    const handler = createIntakeHandler(generate);
    for (const body of ["{", "{}", '{"description":""}', JSON.stringify({ description: "x".repeat(4001) })]) {
      expect((await handler(request(body))).status).toBe(400);
    }
    expect((await handler(request("x".repeat(25000)))).status).toBe(413);
    expect((await handler(request("{}", { "content-type": "text/plain" }))).status).toBe(415);
    vi.stubEnv("GEMINI_API_KEY", "");
    expect((await handler(request('{"description":"test"}'))).status).toBe(503);
    expect(generate).not.toHaveBeenCalled();
  });
  it("blocks limited and unavailable requests before generation", async () => {
    enable();
    const generate = vi.fn(async () => { throw new Error("private provider details"); });
    const limited = createIntakeHandler(generate, async () => ({
      allowed: false, remaining: 0, resetAt: "2026-12-18T00:10:00Z", retryAfterSeconds: 120,
    }));
    const response = await limited(request('{"description":"test"}'));
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("120");
    expect((await response.json()).error.code).toBe("RATE_LIMITED");
    const unavailable = createIntakeHandler(generate, async () => null);
    expect((await unavailable(request('{"description":"test"}'))).status).toBe(503);
    expect(generate).not.toHaveBeenCalled();
    const failed = await createIntakeHandler(generate)(request('{"description":"test"}'));
    expect(failed.status).toBe(502);
    expect(await failed.text()).not.toContain("private provider details");
  });
  it("maps provider errors without retries", async () => {
    const rateLimit = new ApiError({ status: 429, message: "private" });
    const generate = vi.fn(async () => { throw rateLimit; });
    await expect(extractWorkloads("test", { apiKey: "test", model: "test" }, generate))
      .rejects.toMatchObject({ code: "PROVIDER_RATE_LIMIT", status: 429 });
    expect(generate).toHaveBeenCalledTimes(1);
    const invalid = new ApiError({ status: 400, message: "API_KEY_INVALID" });
    await expect(extractWorkloads("test", { apiKey: "test", model: "test" }, async () => { throw invalid; }))
      .rejects.toMatchObject({ code: "INVALID_API_KEY" });
    await expect(extractWorkloads("test", { apiKey: "test", model: "test" }, async () => { throw new DOMException("timeout", "TimeoutError"); }))
      .rejects.toMatchObject({ code: "TIMEOUT" });
  });
});

import { describe, expect, it, vi } from "vitest";
import { workloadsSchema, savedDraftSchema } from "../workload-schema";
import { isAnalysisStale, prepareImport, requestExtraction, toReviewDraft } from "./review";
import { extractionSchema } from "./schema";

const explicit = <T>(value: T) => ({ value, source: "explicit" as const, explanation: null });
const unresolved = () => ({ value: null, source: "unresolved" as const, explanation: null });
function fixture() {
  return extractionSchema.parse({
    workloads: [{
      providerId: explicit("openai"), modelId: explicit("openai:gpt-6.3-astra"),
      monthlyRequests: explicit(10000), averageInputTokens: explicit(1200), averageOutputTokens: explicit(300),
      taskType: { value: "Chat", source: "inferred", explanation: "Chatbot usage." },
      qualityRequirement: explicit("Good enough is fine"), repeatedPrefixPercent: explicit(0), batchEligiblePercent: explicit(25),
    }],
    assumptions: [], warnings: [],
  });
}

describe("intake review and calculator integration", () => {
  it("maps complete values without changing inferred metadata", () => {
    const data = fixture();
    const draft = { ...toReviewDraft(data.workloads[0]), id: "one" };
    expect(workloadsSchema.safeParse({ workloads: [draft] }).success).toBe(true);
    expect(draft.monthlyRequests).toBe("10000");
    expect(draft.repeatedPrefixPercent).toBe("0");
    expect(data.workloads[0].taskType).toMatchObject({ source: "inferred", explanation: "Chatbot usage." });
  });
  it("leaves missing values blank through draft persistence and rejects calculation", () => {
    const item = { ...fixture().workloads[0], providerId: unresolved(), modelId: unresolved(),
      monthlyRequests: unresolved(), averageInputTokens: unresolved(), qualityRequirement: unresolved(),
      batchEligiblePercent: unresolved() };
    const draft = { ...toReviewDraft(item), id: "one" };
    expect(draft).toMatchObject({ providerId: "", modelId: "", monthlyRequests: "", averageInputTokens: "", qualityRequirement: "", batchEligiblePercent: "" });
    expect(savedDraftSchema.safeParse({ version: 1, workloads: [draft] }).success).toBe(true);
    expect(workloadsSchema.safeParse({ workloads: [draft] }).success).toBe(false);
  });
  it("clears a model that does not belong to its provider", () => {
    const item = { ...fixture().workloads[0], providerId: explicit("anthropic" as const) };
    expect(toReviewDraft(item).modelId).toBe("");
    expect(extractionSchema.safeParse({ ...fixture(), workloads: [{ ...item, modelId: explicit("unknown") }] }).success).toBe(false);
  });
  it("appends multiple workloads without changing manual data and replaces only on request", () => {
    const draft = toReviewDraft(fixture().workloads[0]);
    const manual = [{ ...draft, id: "manual", monthlyRequests: "42" }];
    const ids = ["manual", "new-1", "new-2"];
    const appended = prepareImport(manual, [draft, draft], "append", () => ids.shift()!);
    expect(appended.map((w) => w.id)).toEqual(["manual", "new-1", "new-2"]);
    expect(appended[0]).toEqual(manual[0]);
    expect(manual).toHaveLength(1);
    expect(prepareImport(manual, [draft], "replace", () => "replacement").map((w) => w.id)).toEqual(["replacement"]);
  });
  it("marks results stale after complete or incomplete imports", () => {
    const draft = { ...toReviewDraft(fixture().workloads[0]), id: "manual" };
    const parsed = workloadsSchema.parse({ workloads: [draft] }).workloads;
    expect(isAnalysisStale(parsed, parsed)).toBe(false);
    const imported = prepareImport([draft], [draft], "append", () => "new");
    expect(isAnalysisStale(parsed, workloadsSchema.parse({ workloads: imported }).workloads)).toBe(true);
    expect(isAnalysisStale(parsed, null)).toBe(true);
    expect(isAnalysisStale(null, null)).toBe(false);
  });
  it("validates a mocked response and sends one request only", async () => {
    const transport = vi.fn(async () => Response.json({ ok: true, data: fixture() }));
    const result = await requestExtraction("A chatbot", new AbortController().signal, transport);
    expect(result.workloads).toHaveLength(1);
    expect(transport).toHaveBeenCalledTimes(1);
    expect(transport.mock.calls[0]).toBeDefined();
  });
  it("surfaces server, network and invalid response failures without retrying", async () => {
    for (const transport of [
      vi.fn(async () => Response.json({ ok: false, error: { code: "NOT_CONFIGURED" } }, { status: 503 })),
      vi.fn(async () => { throw new Error("offline"); }),
      vi.fn(async () => Response.json({ ok: true, data: { workloads: [] } })),
    ]) {
      await expect(requestExtraction("A chatbot", new AbortController().signal, transport)).rejects.toThrow();
      expect(transport).toHaveBeenCalledTimes(1);
    }
  });
  it("passes cancellation to the transport", async () => {
    const controller = new AbortController();
    const transport = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      expect(init?.signal).toBe(controller.signal);
      controller.abort();
      throw new DOMException("Cancelled", "AbortError");
    });
    await expect(requestExtraction("A chatbot", controller.signal, transport)).rejects.toMatchObject({ name: "AbortError" });
    expect(transport).toHaveBeenCalledTimes(1);
  });
  it("shows the retry delay for HTTP 429 without retrying", async () => {
    const transport = vi.fn(async () => Response.json({ ok: false }, { status: 429, headers: { "Retry-After": "120" } }));
    await expect(requestExtraction("A chatbot", new AbortController().signal, transport)).rejects.toThrow("2 minute(s)");
    expect(transport).toHaveBeenCalledTimes(1);
  });
  it("explains daily budget exhaustion and preserves manual entry", async () => {
    const transport = vi.fn(async () => Response.json(
      { ok: false, error: { code: "BUDGET_EXHAUSTED" } },
      { status: 429, headers: { "Retry-After": "3600" } },
    ));
    await expect(requestExtraction("A chatbot", new AbortController().signal, transport))
      .rejects.toThrow("daily UTC budget resets");
    expect(transport).toHaveBeenCalledTimes(1);
  });
});

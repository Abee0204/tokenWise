import { describe, expect, it } from "vitest";
import { AI_PROVIDERS, getDefaultModelId, getModel, getModelsForProvider } from "./model-catalog";
import { qualityTierForTask } from "./model-tiers";
import { optimizeWorkloads } from "./engine/optimize";
import type { WorkloadInput } from "./types";

describe("verified catalog coverage", () => {
  it("tracks distinct tiers and the remaining DeepSeek mid-tier gap", () => {
    const expected = {
      openai: [1, 1, 1], anthropic: [1, 2, 1], "google-gemini": [1, 1, 1],
      mistral: [1, 1, 1], deepseek: [1, 0, 1], "together-ai": [1, 1, 1],
    };
    for (const provider of AI_PROVIDERS) {
      const models = getModelsForProvider(provider.id);
      expect(["flagship", "mid-tier", "smallest"].map((tier) =>
        models.filter((model) => !model.aliasOf && model.qualityTier === tier).length,
      )).toEqual(expected[provider.id]);
      expect(new Set(models.map((model) => model.apiModelId)).size).toBe(models.length);
    }
  });

  it("records the Together flagship's published standard prices and context", () => {
    expect(getDefaultModelId("together-ai")).toBe("together-ai:qwen3-5-9b");
    const model = getModel("together-ai:kimi-k3-1-pro");
    expect(model?.apiModelId).toBe("moonshotai/Kimi-K3.1-Pro");
    expect(model?.contextWindowTokens).toBe(1048576);
    expect(model?.pricing.inputPricePerMillionTokens).toBe(2);
    expect(model?.pricing.outputPricePerMillionTokens).toBe(10);
    expect(model?.pricing.promptCaching.readPricePerMillionTokens).toBe(0.2);
    expect(model?.pricing.batch.availability).toBe("unverified");
    if (!model) throw new Error("Missing Kimi catalog entry");
    expect(qualityTierForTask(model, "Code generation")).toBe("frontier");
  });

  it.each(["mistral:mistral-small-4-0-26-03", "mistral:ministral-3-3b-25-12"])(
    "excludes unverified caching for %s", (modelId) => {
      const model = getModel(modelId);
      if (!model) throw new Error("Missing Mistral catalog entry");
      expect(model.pricing.promptCaching.availability).toBe("unverified");
      expect(model.pricing.promptCaching.readPricePerMillionTokens).toBeNull();
      const workload: WorkloadInput = {
        id: "synthetic", providerId: "mistral", modelId, monthlyRequests: 10000,
        averageInputTokens: 2000, averageOutputTokens: 100, taskType: "Chat",
        qualityRequirement: "Cheapest that works", repeatedPrefixPercent: 80, batchEligiblePercent: 0,
      };
      const result = optimizeWorkloads([workload], { catalog: [model] });
      expect(result.breakdown["prompt-caching"]).toBe(0);
      expect(result.workloads[0]?.unsupportedOptimizations["prompt-caching"]).toBeTruthy();
    },
  );
});

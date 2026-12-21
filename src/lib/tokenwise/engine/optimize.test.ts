import { describe, expect, it } from "vitest";
import { getModelsForProvider, MODEL_CATALOG } from "../model-catalog";
import type { AIModel, WorkloadInput } from "../types";
import { calculateBaseline } from "./baseline";
import { optimizeWorkloads } from "./optimize";

const IDS = {
  frontier: "openai:gpt-6.3-astra",
  middle: "openai:gpt-6.1-terra",
  small: "openai:gpt-6-luna",
  mistral: "mistral:mistral-large-4-0",
  mistralSmall: "mistral:mistral-small-4-0-26-03",
  gemini: "google-gemini:gemini-4-carbon",
  together: "together-ai:qwen3-5-9b",
} as const;

function fixture(id: string, input: number, output: number, options: {
  qualityTier?: AIModel["qualityTier"];
  category?: AIModel["category"];
  cache?: { read: number; write?: number; availability?: "supported" | "not-supported" | "unverified" };
  batch?: { input: number; output: number; availability?: "supported" | "not-supported" | "unverified" };
  contextWindowTokens?: number | null;
  standardPricingMaxInputTokens?: number | null;
} = {}): AIModel {
  const original = MODEL_CATALOG.find((model) => model.id === id);
  if (!original) throw new Error("Test fixture model is missing: " + id);
  const cacheAvailability = options.cache?.availability ?? (options.cache ? "supported" : "not-supported");
  const batchAvailability = options.batch?.availability ?? (options.batch ? "supported" : "not-supported");
  return {
    ...original,
    qualityTier: options.qualityTier ?? original.qualityTier,
    category: options.category ?? original.category,
    contextWindowTokens: options.contextWindowTokens === undefined ? original.contextWindowTokens : options.contextWindowTokens,
    pricing: {
      currency: "USD",
      standardPricingMaxInputTokens: options.standardPricingMaxInputTokens === null
        ? undefined
        : options.standardPricingMaxInputTokens ?? original.pricing.standardPricingMaxInputTokens,
      inputPricePerMillionTokens: input,
      outputPricePerMillionTokens: output,
      promptCaching: {
        availability: cacheAvailability,
        readPricePerMillionTokens: options.cache?.read ?? null,
        writeOptions: options.cache?.write === undefined ? [] : [{ label: "synthetic cache write", pricePerMillionTokens: options.cache.write }],
        notes: cacheAvailability === "unverified" ? ["Synthetic cache pricing is unverified."] : [],
      },
      batch: {
        availability: batchAvailability,
        inputPricePerMillionTokens: options.batch?.input ?? null,
        outputPricePerMillionTokens: options.batch?.output ?? null,
        notes: batchAvailability === "unverified" ? ["Synthetic batch pricing is unverified."] : [],
      },
      restrictions: [],
      pricingSourceUrl: "synthetic://test-fixture",
      verifiedOn: "2026-12-17",
    },
  };
}

function workload(overrides: Partial<WorkloadInput> = {}): WorkloadInput {
  return {
    id: "workload-1",
    providerId: "openai",
    modelId: IDS.frontier,
    monthlyRequests: 100_000,
    averageInputTokens: 1_000,
    averageOutputTokens: 500,
    taskType: "Chat",
    qualityRequirement: "Must stay frontier",
    repeatedPrefixPercent: 0,
    batchEligiblePercent: 0,
    ...overrides,
  };
}

function options(catalog: readonly AIModel[], extra: Parameters<typeof optimizeWorkloads>[1] = {}) {
  return { ...extra, catalog, commitmentDiscountPercent: extra.commitmentDiscountPercent ?? 0 };
}

describe("deterministic cost engine", () => {
  it("excludes retired Together models from new calculations", () => {
    const retired = ["together-ai:qwen4-max", "together-ai:qwen3-8-flash"];
    expect(getModelsForProvider("together-ai").map((model) => model.id)).not.toEqual(expect.arrayContaining(retired));
    for (const modelId of retired) {
      expect(() => optimizeWorkloads([workload({ providerId: "together-ai", modelId })])).toThrow();
    }
  });
  it("calculates the exact baseline input and output costs", () => {
    const model = fixture(IDS.frontier, 2, 8);
    const result = calculateBaseline(workload(), model);
    expect(result.monthlyCost).toEqual({ input: 200, output: 400, total: 600 });
    expect(result.annualCost).toBe(7_200);
  });

  it("aggregates multiple workloads without rounding intermediate costs", () => {
    const model = fixture(IDS.frontier, 2, 8);
    const result = optimizeWorkloads([workload(), workload({ id: "workload-2" })], options([model]));
    expect(result.totals.currentMonthlyCost).toBe(1_200);
    expect(result.totals.currentAnnualCost).toBe(14_400);
  });

  it("uses a quality-eligible cheaper model for a full downgrade", () => {
    const current = fixture(IDS.frontier, 8, 40);
    const mid = fixture(IDS.middle, 2, 8);
    const result = optimizeWorkloads([workload({ qualityRequirement: "Good enough is fine" })], options([current, mid]));
    expect(result.workloads[0]?.strategy).toBe("full-downgrade");
    expect(result.workloads[0]?.recommendedModel?.id).toBe(IDS.middle);
    expect(result.workloads[0]?.optimizedCost).toBe(600);
  });

  it("rejects cheaper task-ineligible candidates", () => {
    const current = fixture(IDS.frontier, 8, 40);
    const small = fixture(IDS.small, 0.01, 0.01);
    const result = optimizeWorkloads([workload({ taskType: "Code generation", qualityRequirement: "Cheapest that works" })], options([current, small]));
    expect(result.workloads[0]?.strategy).toBe("keep-current");
    expect(result.workloads[0]?.alternatives).toHaveLength(0);
  });

  it("estimates provider-specific cache read and write costs for repeated prefixes", () => {
    const current = fixture(IDS.frontier, 8, 40, { cache: { read: 0.4, write: 10 } });
    const result = optimizeWorkloads([workload({ averageInputTokens: 4_000, averageOutputTokens: 0, repeatedPrefixPercent: 50 })], options([current]));
    expect(result.workloads[0]?.breakdown["prompt-caching"]).toBe(560);
    expect(result.totals.optimizedMonthlyCost).toBe(2_640);
  });

  it("applies batch prices only to the eligible share", () => {
    const current = fixture(IDS.frontier, 2, 8, { batch: { input: 1, output: 4 } });
    const result = optimizeWorkloads([workload({ repeatedPrefixPercent: 0, batchEligiblePercent: 25 })], options([current]));
    expect(result.totals.currentMonthlyCost).toBe(600);
    expect(result.workloads[0]?.breakdown["batch-processing"]).toBe(75);
    expect(result.totals.optimizedMonthlyCost).toBe(525);
  });

  it("does not route traffic to an economical model below the Good enough threshold", () => {
    const current = fixture(IDS.frontier, 8, 40);
    const economical = fixture(IDS.small, 0.1, 0.5);
    const result = optimizeWorkloads([workload({ qualityRequirement: "Good enough is fine" })], options([current, economical]));
    expect(result.workloads[0]?.strategy).toBe("keep-current");
    expect(result.workloads[0]?.routing).toBeNull();
    expect(result.workloads[0]?.recommendedModel).toBeNull();
    expect(result.workloads[0]?.breakdown["model-routing"]).toBe(0);
  });

  it("protects frontier quality from capable models for both downgrade and routing", () => {
    const frontier = fixture(IDS.frontier, 8, 40);
    const capable = fixture(IDS.middle, 1, 4);
    const result = optimizeWorkloads([workload({ qualityRequirement: "Must stay frontier" })], options([frontier, capable]));
    expect(result.workloads[0]?.strategy).toBe("keep-current");
    expect(result.workloads[0]?.recommendedModel).toBeNull();
    expect(result.workloads[0]?.routing).toBeNull();
    expect(result.workloads[0]?.alternatives).toHaveLength(0);
  });

  it("excludes mid-tier models from code recommendations without task-specific quality evidence", () => {
    const frontier = fixture(IDS.frontier, 8, 40);
    const mid = fixture(IDS.middle, 1, 4);
    const result = optimizeWorkloads([workload({ taskType: "Code generation", qualityRequirement: "Good enough is fine" })], options([frontier, mid]));
    expect(result.workloads[0]?.strategy).toBe("keep-current");
    expect(result.workloads[0]?.recommendedModel).toBeNull();
    expect(result.workloads[0]?.alternatives).toHaveLength(0);
  });

  it("keeps the 20 percent commitment as a separate hypothetical alternative", () => {
    const current = fixture(IDS.frontier, 2, 8);
    const result = optimizeWorkloads([workload()], options([current], { commitmentDiscountPercent: 20 }));
    expect(result.workloads[0]?.strategy).toBe("keep-current");
    expect(result.totals.optimizedMonthlyCost).toBe(600);
    expect(result.workloads[0]?.monthlySavings).toBe(0);
    expect(result.workloads[0]?.commitmentScenario.monthlyCost).toBe(480);
    expect(result.workloads[0]?.commitmentScenario.monthlySavings).toBe(120);
    expect(result.workloads[0]?.breakdown["committed-capacity"]).toBe(0);
  });

  it("never attributes both full downgrade and routing to the same requests", () => {
    const current = fixture(IDS.frontier, 8, 40);
    const middle = fixture(IDS.middle, 2, 8);
    const small = fixture(IDS.small, 0.1, 0.5);
    const result = optimizeWorkloads([workload({ qualityRequirement: "Good enough is fine" })], options([current, middle, small]));
    const breakdown = result.workloads[0]?.breakdown;
    expect((breakdown?.["model-downgrade"] ?? 0) === 0 || (breakdown?.["model-routing"] ?? 0) === 0).toBe(true);
    expect(Object.values(breakdown ?? {}).reduce((sum, item) => sum + item, 0)).toBeCloseTo(result.workloads[0]?.monthlySavings ?? 0, 10);
  });

  it("does not stack cache and batch discounts for a provider without verified stacking", () => {
    const current = fixture(IDS.mistral, 2, 8, { cache: { read: 0.2 }, batch: { input: 1, output: 4 } });
    const result = optimizeWorkloads([workload({
      providerId: "mistral", modelId: IDS.mistral, averageInputTokens: 1_000,
      repeatedPrefixPercent: 50, batchEligiblePercent: 100,
    })], options([current]));
    expect(result.workloads[0]?.breakdown["batch-processing"]).toBe(300);
    expect(result.workloads[0]?.breakdown["prompt-caching"]).toBe(0);
    expect(result.workloads[0]?.optimizedCost).toBe(300);
  });

  it("does not stack Gemini implicit cache assumptions with its batch price without explicit combination proof", () => {
    const current = fixture(IDS.gemini, 2, 8, { cache: { read: 0.2 }, batch: { input: 1, output: 4 } });
    const result = optimizeWorkloads([workload({
      providerId: "google-gemini", modelId: IDS.gemini, averageInputTokens: 1_000,
      repeatedPrefixPercent: 100, batchEligiblePercent: 100,
    })], options([current]));
    expect(result.workloads[0]?.breakdown["batch-processing"]).toBe(300);
    expect(result.workloads[0]?.breakdown["prompt-caching"]).toBe(0);
    expect(result.workloads[0]?.optimizedCost).toBe(300);
  });

  it("reports unavailable cache and batch paths when catalog eligibility is unverified", () => {
    const current = fixture(IDS.together, 1, 2, {
      cache: { read: 0.1, availability: "unverified" },
      batch: { input: 0.5, output: 1, availability: "unverified" },
    });
    const result = optimizeWorkloads([workload({
      providerId: "together-ai", modelId: IDS.together, averageInputTokens: 5_000,
      repeatedPrefixPercent: 50, batchEligiblePercent: 50,
    })], options([current]));
    expect(result.workloads[0]?.unsupportedOptimizations["prompt-caching"]).toBeTruthy();
    expect(result.workloads[0]?.unsupportedOptimizations["batch-processing"]).toBeTruthy();
  });

  it("keeps the current model if no cheaper eligible alternative is available", () => {
    const current = fixture(IDS.frontier, 2, 8);
    const result = optimizeWorkloads([workload()], options([current]));
    expect(result.workloads[0]?.strategy).toBe("keep-current");
    expect(result.totals.monthlySavings).toBe(0);
  });

  it("handles zero input and boundary percentages without creating negative costs", () => {
    const current = fixture(IDS.frontier, 2, 8);
    const result = optimizeWorkloads([workload({ monthlyRequests: 1, averageInputTokens: 0, averageOutputTokens: 7, repeatedPrefixPercent: 100, batchEligiblePercent: 100 })], options([current]));
    expect(result.totals.currentMonthlyCost).toBe(0.000056);
    expect(result.totals.optimizedMonthlyCost).toBeGreaterThanOrEqual(0);
    expect(result.totals.savingsPercent).toBe(0);
  });

  it("computes annual savings and savings percentage from unrounded values", () => {
    const current = fixture(IDS.frontier, 2, 8);
    const mid = fixture(IDS.middle, 1, 4);
    const result = optimizeWorkloads([workload({ qualityRequirement: "Good enough is fine" })], options([current, mid]));
    expect(result.totals.monthlySavings).toBe(300);
    expect(result.totals.annualSavings).toBe(3_600);
    expect(result.totals.savingsPercent).toBe(50);
  });

  it("rejects NaN and infinite workload values", () => {
    const current = fixture(IDS.frontier, 2, 8);
    expect(() => optimizeWorkloads([workload({ averageInputTokens: Number.NaN })], options([current]))).toThrow();
    expect(() => optimizeWorkloads([workload({ monthlyRequests: Number.POSITIVE_INFINITY })], options([current]))).toThrow();
  });

  it("returns identical JSON for identical inputs and pricing", () => {
    const current = fixture(IDS.frontier, 8, 40);
    const middle = fixture(IDS.middle, 2, 8);
    const input = [workload({ qualityRequirement: "Good enough is fine" })];
    expect(JSON.stringify(optimizeWorkloads(input, options([current, middle]))))
      .toBe(JSON.stringify(optimizeWorkloads(input, options([current, middle]))));
  });

  it("reconciles all method attributions to final savings", () => {
    const current = fixture(IDS.frontier, 8, 40, { batch: { input: 4, output: 20 } });
    const mid = fixture(IDS.middle, 2, 8, { batch: { input: 1, output: 4 } });
    const input = workload({ qualityRequirement: "Good enough is fine", batchEligiblePercent: 40 });
    const result = optimizeWorkloads([input], options([current, mid]));
    const attributed = Object.values(result.breakdown).reduce((sum, item) => sum + item, 0);
    expect(attributed).toBeCloseTo(result.totals.monthlySavings, 10);
    expect(result.totals.currentMonthlyCost - result.totals.optimizedMonthlyCost).toBeCloseTo(attributed, 10);
  });

  it("reconciles the two-workload example without unverified Mistral cache discounts", () => {
    const result = optimizeWorkloads([
      workload({
        id: "browser-chat", modelId: IDS.frontier, providerId: "openai", taskType: "Chat",
        qualityRequirement: "Good enough is fine", monthlyRequests: 100_000,
        averageInputTokens: 1_000, averageOutputTokens: 500, repeatedPrefixPercent: 20, batchEligiblePercent: 25,
      }),
      workload({
        id: "browser-agent", modelId: IDS.frontier, providerId: "openai", taskType: "Agentic / Multi-step",
        qualityRequirement: "Must stay frontier", monthlyRequests: 1_000,
        averageInputTokens: 1_000, averageOutputTokens: 500,
      }),
    ]);
    expect(MODEL_CATALOG.find((model) => model.id === IDS.frontier)?.pricing).toMatchObject({ inputPricePerMillionTokens: 8, outputPricePerMillionTokens: 40 });
    expect(MODEL_CATALOG.find((model) => model.id === IDS.mistralSmall)?.pricing).toMatchObject({ inputPricePerMillionTokens: 0.15, outputPricePerMillionTokens: 0.6 });
    expect(MODEL_CATALOG.find((model) => model.id === IDS.mistral)?.pricing).toMatchObject({ inputPricePerMillionTokens: 0.7, outputPricePerMillionTokens: 2.1 });
    expect(result.workloads[0]?.recommendedModel?.id).toBe(IDS.mistralSmall);
    expect(result.workloads[0]?.currentCost).toBe(2_800);
    expect(result.workloads[0]?.optimizedCost).toBeCloseTo(39.375, 10);
    expect(result.workloads[1]?.recommendedModel?.id).toBe(IDS.mistral);
    expect(result.workloads[1]?.currentCost).toBe(28);
    expect(result.workloads[1]?.optimizedCost).toBe(1.75);
    expect(result.totals.currentMonthlyCost).toBe(2_828);
    expect(result.totals.optimizedMonthlyCost).toBeCloseTo(41.125, 10);
    expect(result.totals.monthlySavings).toBeCloseTo(2_786.875, 10);
    expect(result.totals.savingsPercent).toBeCloseTo(2786.875 / 2828 * 100, 10);
  });

  it("evaluates a higher list-price model when its verified batch rate makes the combined strategy cheaper", () => {
    const current = fixture(IDS.frontier, 1, 1, { standardPricingMaxInputTokens: null });
    const higherList = fixture(IDS.middle, 2, 2, { batch: { input: 0, output: 0 }, standardPricingMaxInputTokens: null });
    const result = optimizeWorkloads([workload({ monthlyRequests: 1, averageInputTokens: 500_000, averageOutputTokens: 500_000, batchEligiblePercent: 100, qualityRequirement: "Good enough is fine" })], options([current, higherList]));
    const row = result.workloads[0];
    expect(row?.strategy).toBe("full-downgrade");
    expect(row?.recommendedModel?.id).toBe(IDS.middle);
    expect(row?.optimizedCost).toBe(0);
    expect(row?.breakdown["model-downgrade"]).toBe(-1);
    expect(row?.breakdown["batch-processing"]).toBe(2);
    expect(row?.monthlySavings).toBe(1);
  });

  it("rejects context-incompatible alternatives and errors when the selected context is exceeded", () => {
    const current = fixture(IDS.frontier, 8, 40, { contextWindowTokens: 4_096 });
    const tooSmall = fixture(IDS.middle, 0.1, 0.1, { contextWindowTokens: 512 });
    const request = workload({ averageInputTokens: 1_000, averageOutputTokens: 500, qualityRequirement: "Good enough is fine" });
    const result = optimizeWorkloads([request], options([current, tooSmall]));
    expect(result.workloads[0]?.alternatives).toHaveLength(0);
    expect(result.workloads[0]?.recommendedModel).toBeNull();
    expect(() => optimizeWorkloads([workload({ averageInputTokens: 4_000, averageOutputTokens: 500 })], options([current]))).toThrow(/context window/i);
  });

  it("excludes candidates with unverified context windows", () => {
    const current = fixture(IDS.frontier, 8, 40);
    const unknownContext = fixture(IDS.middle, 0.1, 0.1, { contextWindowTokens: null });
    const result = optimizeWorkloads([workload({ qualityRequirement: "Good enough is fine" })], options([current, unknownContext]));
    expect(result.workloads[0]?.recommendedModel).toBeNull();
    expect(result.workloads[0]?.unsupportedOptimizations["context-window"]).toMatch(/not verified/i);
  });

  it("does not silently apply standard prices above a published long-prompt threshold", () => {
    const haiku = fixture("anthropic:claude-haiku-5-5", 0.1, 0.5);
    expect(() => optimizeWorkloads([workload({
      providerId: "anthropic", modelId: haiku.id, averageInputTokens: 100_001,
    })], options([haiku]))).toThrow(/long-prompt pricing is not modeled/i);
    const current = fixture(IDS.frontier, 8, 40);
    const result = optimizeWorkloads([workload({
      averageInputTokens: 100_001, qualityRequirement: "Cheapest that works",
    })], options([current, haiku]));
    expect(result.workloads[0]?.alternatives.some((candidate) => candidate.modelId === haiku.id)).toBe(false);
    expect(result.workloads[0]?.unsupportedOptimizations["pricing-condition"]).toMatch(/long-prompt/i);
  });

  it("treats DeepSeek V4 Pro and Flash as distinct listed models with distinct prices", () => {
    const pro = MODEL_CATALOG.find((model) => model.id === "deepseek:deepseek-v4-pro");
    const flash = MODEL_CATALOG.find((model) => model.id === "deepseek:deepseek-flash");
    expect(pro?.aliasOf).toBeUndefined();
    expect(pro?.pricing.inputPricePerMillionTokens).toBe(1.32);
    expect(flash?.pricing.inputPricePerMillionTokens).toBe(0.3);
    if (!pro || !flash) throw new Error("DeepSeek test catalog entries are missing.");
    const proResult = optimizeWorkloads([workload({
      modelId: "deepseek:deepseek-v4-pro", providerId: "deepseek", taskType: "Chat",
      qualityRequirement: "Cheapest that works", monthlyRequests: 100_000,
    })], options([pro, flash]));
    expect(proResult.workloads[0]?.alternatives.some((entry) => entry.modelId === flash?.id)).toBe(true);
  });

  it("keeps top alternatives sorted by list cost with stable tie breaking", () => {
    const current = fixture(IDS.frontier, 10, 10);
    const first = fixture(IDS.middle, 1, 1);
    const second = fixture(IDS.mistral, 1, 1);
    const small = fixture(IDS.small, 3, 3);
    const result = optimizeWorkloads([workload({ qualityRequirement: "Good enough is fine", averageInputTokens: 1_000, averageOutputTokens: 1_000 })], options([current, first, second, small]));
    expect(result.workloads[0]?.alternatives.map((entry) => entry.modelId)).toEqual([IDS.mistral, IDS.middle]);
  });

  it("rejects unsafe integer usage and aggregates mixed workloads exactly", () => {
    const current = fixture(IDS.frontier, 2, 8);
    expect(() => optimizeWorkloads([workload({ monthlyRequests: Number.MAX_SAFE_INTEGER + 1 })], options([current]))).toThrow();
    const result = optimizeWorkloads([
      workload({ id: "frontier", averageInputTokens: 1_000, averageOutputTokens: 500 }),
      workload({ id: "small", modelId: IDS.small, averageInputTokens: 1_000, averageOutputTokens: 500, monthlyRequests: 10_000, qualityRequirement: "Cheapest that works" }),
    ]);
    expect(result.totals.currentMonthlyCost).toBeGreaterThan(0);
    expect(result.totals.currentMonthlyCost - result.totals.optimizedMonthlyCost).toBeCloseTo(result.totals.monthlySavings, 10);
    for (const row of result.workloads) {
      expect(row.segments.reduce((sum, segment) => sum + segment.requests, 0)).toBeCloseTo(row.workload.monthlyRequests, 10);
      expect(row.segments.reduce((sum, segment) => sum + segment.inputTokens, 0)).toBeCloseTo(row.workload.monthlyRequests * row.workload.averageInputTokens, 10);
      expect(row.segments.reduce((sum, segment) => sum + segment.outputTokens, 0)).toBeCloseTo(row.workload.monthlyRequests * row.workload.averageOutputTokens, 10);
    }
  });

});







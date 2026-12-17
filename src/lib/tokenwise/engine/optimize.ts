import { MODEL_CATALOG } from "../model-catalog";
import { workloadsSchema } from "../workload-schema";
import type { AIModel, TaskType, WorkloadInput } from "../types";
import { calculateBaseline } from "./baseline";
import { meetsQualityRequirement, qualityTradeOff, taskQualityTier } from "./quality";
import { CostEngineError, type AlternativeModel, type EngineAssumptions, type EngineResult, type OptimizationAttribution, type OptimizationMethod, type RecommendationStrategy, type TrafficSegmentResult, type WorkloadResult } from "./types";

const DEFAULTS: EngineAssumptions = {
  cacheHitRate: 0.5,
  cacheMinimumPrefixTokens: { openai: 1024, anthropic: 512, "google-gemini": 4096, mistral: 64 },
  routingPercentByTask: {
    "Chat": 20, "Classification / Extraction": 30, "Summarisation": 20,
    "Code generation": 10, "RAG / Q&A": 15, "Agentic / Multi-step": 5,
  },
  commitmentDiscountPercent: 20,
  catalog: MODEL_CATALOG,
};

// Only providers whose official pricing docs explicitly permit or price the combined modifiers.
const STACKING_ALLOWED: ReadonlySet<AIModel["providerId"]> = new Set(["openai", "anthropic"]);
const METHODS: OptimizationAttribution = {
  "model-downgrade": 0, "model-routing": 0, "prompt-caching": 0,
  "batch-processing": 0, "committed-capacity": 0,
};
const PER_MILLION = 1_000_000;

type Traffic = { model: AIModel; share: number };
type TrafficEvaluation = {
  listCost: number; batchCost: number; cachedCost: number;
  batchSaving: number; cacheSaving: number;
  segments: TrafficSegmentResult[];
  unsupported: Partial<Record<"prompt-caching" | "batch-processing", string>>;
};

function ratesAreValid(model: AIModel): boolean {
  return [model.pricing.inputPricePerMillionTokens, model.pricing.outputPricePerMillionTokens].every((rate) => Number.isFinite(rate) && rate >= 0);
}

function calculateTraffic(workload: WorkloadInput, traffic: Traffic[], assumptions: EngineAssumptions): TrafficEvaluation {
  let listCost = 0;
  let batchCost = 0;
  let cachedCost = 0;
  let batchSaving = 0;
  let cacheSaving = 0;
  const segments: TrafficSegmentResult[] = [];
  const unsupported: TrafficEvaluation["unsupported"] = {};
  const canBatch = workload.batchEligiblePercent > 0;
  const canCache = workload.repeatedPrefixPercent > 0 && workload.averageInputTokens > 0;

  for (const item of traffic) {
    const model = item.model;
    const pricing = model.pricing;
    if (!ratesAreValid(model)) throw new CostEngineError("INVALID_PRICING", "Invalid list price for " + model.displayName + ".");
    const requests = workload.monthlyRequests * item.share;
    const batchSupported = pricing.batch.availability === "supported"
      && pricing.batch.inputPricePerMillionTokens !== null && pricing.batch.outputPricePerMillionTokens !== null
      && Number.isFinite(pricing.batch.inputPricePerMillionTokens) && pricing.batch.inputPricePerMillionTokens >= 0
      && Number.isFinite(pricing.batch.outputPricePerMillionTokens) && pricing.batch.outputPricePerMillionTokens >= 0;
    const batchFraction = canBatch && batchSupported ? workload.batchEligiblePercent / 100 : 0;
    if (canBatch && !batchSupported) unsupported["batch-processing"] = pricing.batch.notes.join(" ") || "Published batch prices or model eligibility are unavailable.";
    const cacheRate = pricing.promptCaching.readPricePerMillionTokens;
    const cacheMinimum = assumptions.cacheMinimumPrefixTokens[model.providerId];
    const prefixPerRequest = workload.averageInputTokens * workload.repeatedPrefixPercent / 100;
    const cacheSupported = pricing.promptCaching.availability === "supported"
      && cacheRate !== null && Number.isFinite(cacheRate) && cacheMinimum !== undefined && prefixPerRequest >= cacheMinimum;
    if (canCache && !cacheSupported) {
      unsupported["prompt-caching"] = cacheMinimum === undefined
        ? "A cache hit threshold or provider-specific cache assumption is not verified for this provider."
        : pricing.promptCaching.notes.join(" ") || "The repeated prefix is below the documented cache minimum or no verified read price is available.";
    }

    const groupFractions = [
      { execution: "real-time" as const, fraction: 1 - batchFraction, isBatch: false },
      { execution: "batch" as const, fraction: batchFraction, isBatch: true },
    ].filter((group) => group.fraction > 0);

    for (const group of groupFractions) {
      const groupRequests = requests * group.fraction;
      const inputTokens = groupRequests * workload.averageInputTokens;
      const outputTokens = groupRequests * workload.averageOutputTokens;
      const inputRate = group.isBatch ? pricing.batch.inputPricePerMillionTokens as number : pricing.inputPricePerMillionTokens;
      const outputRate = group.isBatch ? pricing.batch.outputPricePerMillionTokens as number : pricing.outputPricePerMillionTokens;
      const groupListCost = inputTokens / PER_MILLION * inputRate + outputTokens / PER_MILLION * outputRate;
      const repeatedTokens = cacheSupported ? inputTokens * workload.repeatedPrefixPercent / 100 : 0;
      const canStack = group.isBatch && STACKING_ALLOWED.has(model.providerId);
      let groupCacheCost = groupListCost;
      let cacheApplied = false;
      if (cacheSupported && repeatedTokens > 0 && (!group.isBatch || canStack)) {
        const readPrice = cacheRate as number;
        const writePrice = pricing.promptCaching.writeOptions[0]?.pricePerMillionTokens ?? pricing.inputPricePerMillionTokens;
        const batchInputMultiplier = group.isBatch ? (pricing.inputPricePerMillionTokens > 0 ? (pricing.batch.inputPricePerMillionTokens as number) / pricing.inputPricePerMillionTokens : 0) : 1;
        if (![writePrice, readPrice, batchInputMultiplier].every((number) => Number.isFinite(number) && number >= 0)) {
          throw new CostEngineError("INVALID_PRICING", "Invalid cache price for " + model.displayName + ".");
        }
        const cacheExpectedRate = assumptions.cacheHitRate * readPrice + (1 - assumptions.cacheHitRate) * writePrice;
        const adjustedCacheRate = cacheExpectedRate * (canStack ? batchInputMultiplier : 1);
        const savings = repeatedTokens / PER_MILLION * (inputRate - adjustedCacheRate);
        if (adjustedCacheRate < inputRate) {
          groupCacheCost = groupListCost - savings;
          cacheApplied = true;
        }
      }
      listCost += group.isBatch ? (
        inputTokens / PER_MILLION * pricing.inputPricePerMillionTokens
        + outputTokens / PER_MILLION * pricing.outputPricePerMillionTokens
      ) : groupListCost;
      batchCost += groupListCost;
      cachedCost += groupCacheCost;
      segments.push({
        modelId: model.id, providerId: model.providerId, requests: groupRequests, inputTokens, outputTokens,
        execution: group.execution,
        caching: cacheApplied ? "estimated" : "not-applied",
        cost: groupCacheCost,
      });
    }
  }
  batchSaving = listCost - batchCost;
  cacheSaving = batchCost - cachedCost;
  return { listCost, batchCost, cachedCost: Math.max(0, cachedCost), batchSaving: Math.max(0, batchSaving), cacheSaving: Math.max(0, cacheSaving), segments, unsupported };
}


function contextFits(workload: WorkloadInput, model: AIModel): boolean {
  const limit = model.contextWindowTokens;
  const estimatedContext = workload.averageInputTokens + workload.averageOutputTokens;
  return typeof limit === "number" && Number.isFinite(limit) && limit > 0
    && Number.isFinite(estimatedContext) && estimatedContext <= limit;
}

function standardPricingFits(workload: WorkloadInput, model: AIModel): boolean {
  return model.pricing.standardPricingMaxInputTokens === undefined
    || workload.averageInputTokens <= model.pricing.standardPricingMaxInputTokens;
}

function canonicalModelId(model: AIModel, catalog: readonly AIModel[]): string {
  let current = model;
  const seen = new Set<string>();
  while (current.aliasOf && !seen.has(current.id)) {
    seen.add(current.id);
    const next = catalog.find((entry) => entry.id === current.aliasOf);
    if (!next) break;
    current = next;
  }
  return current.id;
}

function isSameEffectiveModel(left: AIModel, right: AIModel, catalog: readonly AIModel[]): boolean {
  return canonicalModelId(left, catalog) === canonicalModelId(right, catalog);
}

function emptyBreakdown(): OptimizationAttribution {
  return { ...METHODS };
}

function sumCosts(workloads: WorkloadResult[], key: "currentCost" | "optimizedCost"): number {
  return workloads.reduce((sum, result) => sum + result[key], 0);
}

function validateInputs(workloads: WorkloadInput[], catalog: readonly AIModel[]): void {
  const parsed = workloadsSchema.safeParse({ workloads });
  if (!parsed.success) throw new CostEngineError("INVALID_WORKLOAD", parsed.error.issues[0]?.message ?? "Invalid workload input.");
  for (const workload of workloads) {
    for (const [value, label] of [
      [workload.monthlyRequests, "Monthly requests"],
      [workload.averageInputTokens, "Average input tokens"],
      [workload.averageOutputTokens, "Average output tokens"],
    ] as const) {
      if (!Number.isSafeInteger(value)) {
        throw new CostEngineError("INVALID_WORKLOAD", label + " must be a safe integer.");
      }
    }
    const model = catalog.find((entry) => entry.id === workload.modelId);
    if (!model) throw new CostEngineError("MODEL_NOT_FOUND", "Selected model was not found in the pricing catalog.");
    if (model.providerId !== workload.providerId) throw new CostEngineError("MODEL_PROVIDER_MISMATCH", "Selected model does not belong to the selected provider.");
    if (!standardPricingFits(workload, model)) throw new CostEngineError("PRICING_CONDITION_UNSUPPORTED", "The selected workload exceeds this model's verified standard-price prompt threshold; long-prompt pricing is not modeled.");
    if (model.contextWindowTokens != null && workload.averageInputTokens + workload.averageOutputTokens > model.contextWindowTokens) throw new CostEngineError("CONTEXT_WINDOW_EXCEEDED", "Average input plus output tokens exceed the selected model context window.");
    if (!ratesAreValid(model)) throw new CostEngineError("INVALID_PRICING", "Selected model has an invalid published list price.");
  }
}

function sortedAlternatives(workload: WorkloadInput, current: AIModel, models: readonly AIModel[]): AlternativeModel[] {
  const currentCost = calculateBaseline(workload, current).monthlyCost.total;
  return models
    .filter((candidate) => !isSameEffectiveModel(candidate, current, models) && ratesAreValid(candidate))
    .filter((candidate) => contextFits(workload, candidate))
    .filter((candidate) => standardPricingFits(workload, candidate))
    .filter((candidate) => meetsQualityRequirement(taskQualityTier(candidate, workload.taskType), workload.qualityRequirement))
    .map((candidate) => {
      const cost = calculateBaseline(workload, candidate).monthlyCost.total;
      const tier = taskQualityTier(candidate, workload.taskType);
      return {
        modelId: candidate.id, modelName: candidate.displayName, providerId: candidate.providerId,
        monthlyCost: cost, inputPricePerMillion: candidate.pricing.inputPricePerMillionTokens,
        outputPricePerMillion: candidate.pricing.outputPricePerMillionTokens, qualityTier: tier,
        potentialMonthlySavings: Math.max(0, currentCost - cost), tradeOff: qualityTradeOff(tier),
        reason: "Meets the configured task-quality heuristic and has verified list pricing.",
      };
    })
    .filter((candidate) => candidate.monthlyCost < currentCost)
    .sort((left, right) => left.monthlyCost - right.monthlyCost || left.modelId.localeCompare(right.modelId))
    .slice(0, 3);
}

function optimizeOne(workload: WorkloadInput, assumptions: EngineAssumptions): WorkloadResult {
  const currentModel = assumptions.catalog.find((entry) => entry.id === workload.modelId);
  if (!currentModel) throw new CostEngineError("MODEL_NOT_FOUND", "Selected model was not found in the pricing catalog.");
  const baseline = calculateBaseline(workload, currentModel).monthlyCost.total;
  const qualityCandidates = assumptions.catalog
    .filter((candidate) => !isSameEffectiveModel(candidate, currentModel, assumptions.catalog))
    .filter((candidate) => ratesAreValid(candidate))
    .filter((candidate) => contextFits(workload, candidate))
    .filter((candidate) => standardPricingFits(workload, candidate))
    .filter((candidate) => meetsQualityRequirement(taskQualityTier(candidate, workload.taskType), workload.qualityRequirement));
  const cheaper = qualityCandidates.filter((candidate) => calculateBaseline(workload, candidate).monthlyCost.total < baseline);

  const currentEval = calculateTraffic(workload, [{ model: currentModel, share: 1 }], assumptions);
  const options: { strategy: RecommendationStrategy; traffic: Traffic[]; evaluation: TrafficEvaluation; modelAttribution: OptimizationMethod; routed: AIModel | null; listCost: number }[] = [
    { strategy: "keep-current", traffic: [{ model: currentModel, share: 1 }], evaluation: currentEval, modelAttribution: "model-downgrade", routed: null, listCost: baseline },
  ];
  for (const candidate of qualityCandidates) {
    const fullTraffic = [{ model: candidate, share: 1 }];
    options.push({
      strategy: "full-downgrade", traffic: fullTraffic,
      evaluation: calculateTraffic(workload, fullTraffic, assumptions), modelAttribution: "model-downgrade", routed: null,
      listCost: calculateBaseline(workload, candidate).monthlyCost.total,
    });

  }

  const canAssumeEasyRequestRouting = meetsQualityRequirement(taskQualityTier(currentModel, workload.taskType), workload.qualityRequirement);
  if (canAssumeEasyRequestRouting) {
    const routeShare = assumptions.routingPercentByTask[workload.taskType] / 100;
    const routingCandidates = assumptions.catalog
      .filter((candidate) => !isSameEffectiveModel(candidate, currentModel, assumptions.catalog) && ratesAreValid(candidate))
      .filter((candidate) => contextFits(workload, candidate))
      .filter((candidate) => standardPricingFits(workload, candidate))
      .filter((candidate) => meetsQualityRequirement(taskQualityTier(candidate, workload.taskType), workload.qualityRequirement))
      .filter((candidate) => calculateBaseline(workload, candidate).monthlyCost.total < baseline)
      .sort((left, right) => calculateBaseline(workload, left).monthlyCost.total - calculateBaseline(workload, right).monthlyCost.total || left.id.localeCompare(right.id));
    if (Number.isFinite(routeShare) && routeShare > 0 && routeShare < 1) {
      for (const candidate of routingCandidates) {
        const routedTraffic = [{ model: currentModel, share: 1 - routeShare }, { model: candidate, share: routeShare }];
        options.push({
          strategy: "partial-routing", traffic: routedTraffic,
          evaluation: calculateTraffic(workload, routedTraffic, assumptions), modelAttribution: "model-routing", routed: candidate,
          listCost: (1 - routeShare) * baseline + routeShare * calculateBaseline(workload, candidate).monthlyCost.total,
        });
      }
    }
  }

  const optimizedOptions = options.filter((option) => option.evaluation.cachedCost < baseline)
    .sort((left, right) => left.evaluation.cachedCost - right.evaluation.cachedCost
      || (left.strategy === "keep-current" ? -1 : right.strategy === "keep-current" ? 1 : left.strategy.localeCompare(right.strategy))
      || (left.routed?.id ?? "").localeCompare(right.routed?.id ?? ""));
  const best = optimizedOptions[0];
  const commitmentCost = baseline * (1 - assumptions.commitmentDiscountPercent / 100);
  const chosenCost = best?.evaluation.cachedCost ?? baseline;
  const breakdown = emptyBreakdown();
  const unsupported: WorkloadResult["unsupportedOptimizations"] = {};
  const selected = best?.evaluation;
  if (selected) {
    if (best.strategy === "full-downgrade") breakdown["model-downgrade"] = baseline - best.listCost;
    if (best.strategy === "partial-routing") breakdown["model-routing"] = baseline - best.listCost;
    breakdown["batch-processing"] = selected.batchSaving;
    breakdown["prompt-caching"] = selected.cacheSaving;
    Object.assign(unsupported, selected.unsupported);
  }

  const totalSavings = Math.max(0, baseline - chosenCost);
  const sumAttributions = Object.values(breakdown).reduce((sum, amount) => sum + amount, 0);
  const reconciliationDelta = totalSavings - sumAttributions;
  if (Math.abs(reconciliationDelta) > Math.max(1e-8, baseline * 1e-10)) {
    throw new CostEngineError("NUMERIC_OVERFLOW", "Optimization savings did not reconcile with the calculated cost.");
  }
  if (reconciliationDelta !== 0) {
    const attributionKey = best?.strategy === "partial-routing" ? "model-routing" : best?.strategy === "full-downgrade" ? "model-downgrade" : "prompt-caching";
    breakdown[attributionKey] += reconciliationDelta;
  }

  const strategy: RecommendationStrategy = best?.strategy ?? "keep-current";
  const recommended = strategy === "full-downgrade" ? best?.traffic[0]?.model : best?.routed;
  const alternatives = sortedAlternatives(workload, currentModel, assumptions.catalog);
  if (workload.repeatedPrefixPercent > 0 && workload.averageInputTokens > 0 && currentEval.unsupported["prompt-caching"]) unsupported["prompt-caching"] = currentEval.unsupported["prompt-caching"];
  if (workload.batchEligiblePercent > 0 && currentEval.unsupported["batch-processing"]) unsupported["batch-processing"] = currentEval.unsupported["batch-processing"];
  if (cheaper.length === 0) unsupported["model-routing"] = "No cheaper model in the catalog meets this task's configured quality threshold and has valid list pricing.";
  if (assumptions.catalog.some((candidate) => ratesAreValid(candidate) && meetsQualityRequirement(taskQualityTier(candidate, workload.taskType), workload.qualityRequirement) && candidate.contextWindowTokens == null)) {
    unsupported["context-window"] = "Some otherwise eligible models were excluded because their API context limit is not verified in the catalog.";
  }
  if (assumptions.catalog.some((candidate) => ratesAreValid(candidate)
    && meetsQualityRequirement(taskQualityTier(candidate, workload.taskType), workload.qualityRequirement)
    && candidate.pricing.standardPricingMaxInputTokens !== undefined
    && workload.averageInputTokens > candidate.pricing.standardPricingMaxInputTokens)) {
    unsupported["pricing-condition"] = "Models with unmodeled long-prompt rate tiers were excluded from alternatives.";
  }
  if (currentModel.contextWindowTokens == null) {
    unsupported["context-window"] = "The selected model's context limit is unverified; its baseline is estimated, but context fit cannot be confirmed.";
  }
  const savings = totalSavings;
  const percentage = baseline > 0 ? savings / baseline * 100 : 0;
  const explanation = strategy === "full-downgrade" && recommended
      ? "A lower-priced model passes the configured task-quality heuristic; validate with representative prompts before switching."
      : strategy === "partial-routing" && recommended
        ? "A conservative assumed share of easier requests is routed to a cheaper model; verify routing quality before rollout."
        : savings > 0
          ? "Published cache and/or batch pricing reduces eligible traffic under the documented assumptions."
          : alternatives.length === 0
            ? "No cheaper quality-eligible model has verified list pricing; no lower-cost alternative is recommended."
            : "No evaluated optimization reduced the monthly cost under the configured assumptions.";
  const tradeOffs = [
    ...(strategy === "partial-routing" ? ["Routing share is a configurable assumption, not a measured request-difficulty distribution. The routed model independently passes the workload quality threshold."] : []),
    ...(strategy === "full-downgrade" ? ["Model-family quality is a heuristic, not proof of equivalent outputs."] : []),

    ...(selected?.cacheSaving ? ["Caching assumes a 50% hit rate; prefix reuse does not guarantee cache hits and cache lifetimes vary."] : []),
    ...(selected?.batchSaving ? ["Batch savings apply only to the entered eligible request share and introduce asynchronous latency up to 24 hours."] : []),
  ];
  const segments = selected?.segments ?? currentEval.segments;

  return {
    workload, currentModel: { id: currentModel.id, name: currentModel.displayName, providerId: currentModel.providerId },
    currentCost: baseline, strategy, recommendedModel: recommended ? { id: recommended.id, name: recommended.displayName, providerId: recommended.providerId } : null,
    routing: strategy === "partial-routing" && best?.routed ? {
      currentModelSharePercent: 100 - assumptions.routingPercentByTask[workload.taskType],
      alternateModelSharePercent: assumptions.routingPercentByTask[workload.taskType],
      alternateModelId: best.routed.id,
    } : null,
    optimizedCost: Math.max(0, chosenCost), monthlySavings: savings, annualSavings: savings * 12,
    savingsPercent: percentage, breakdown, alternatives, explanation, tradeOffs, unsupportedOptimizations: unsupported, segments,
    commitmentScenario: { monthlyCost: commitmentCost, monthlySavings: baseline - commitmentCost, discountPercent: assumptions.commitmentDiscountPercent, hypothetical: true },
  };
}

export function createDefaultAssumptions(catalog: readonly AIModel[] = MODEL_CATALOG): EngineAssumptions {
  return { ...DEFAULTS, routingPercentByTask: { ...DEFAULTS.routingPercentByTask }, cacheMinimumPrefixTokens: { ...DEFAULTS.cacheMinimumPrefixTokens }, catalog };
}

export function optimizeWorkloads(workloads: WorkloadInput[], overrides: Partial<Omit<EngineAssumptions, "catalog">> & { catalog?: readonly AIModel[] } = {}): EngineResult {
  const assumptions: EngineAssumptions = {
    ...createDefaultAssumptions(overrides.catalog),
    ...overrides,
    routingPercentByTask: { ...DEFAULTS.routingPercentByTask, ...overrides.routingPercentByTask },
    cacheMinimumPrefixTokens: { ...DEFAULTS.cacheMinimumPrefixTokens, ...overrides.cacheMinimumPrefixTokens },
    catalog: overrides.catalog ?? MODEL_CATALOG,
  };
  if (!Number.isFinite(assumptions.cacheHitRate) || assumptions.cacheHitRate < 0 || assumptions.cacheHitRate > 1
    || !Number.isFinite(assumptions.commitmentDiscountPercent) || assumptions.commitmentDiscountPercent < 0 || assumptions.commitmentDiscountPercent > 100) {
    throw new CostEngineError("INVALID_WORKLOAD", "Engine assumptions must be finite percentages from 0 to 100.");
  }
  const routingPercentages = Object.values(assumptions.routingPercentByTask);
  if (routingPercentages.some((value) => !Number.isFinite(value) || value < 0 || value > 100)) {
    throw new CostEngineError("INVALID_WORKLOAD", "Routing assumptions must be finite percentages from 0 to 100.");
  }
  validateInputs(workloads, assumptions.catalog);
  const results = workloads.map((workload) => optimizeOne(workload, assumptions));
  const currentMonthlyCost = sumCosts(results, "currentCost");
  const optimizedMonthlyCost = sumCosts(results, "optimizedCost");
  if (!Number.isFinite(currentMonthlyCost) || !Number.isFinite(optimizedMonthlyCost) || optimizedMonthlyCost > currentMonthlyCost) {
    throw new CostEngineError("NUMERIC_OVERFLOW", "Aggregate costs are not finite or optimized cost exceeds baseline.");
  }
  const monthlySavings = currentMonthlyCost - optimizedMonthlyCost;
  const currentAnnualCost = currentMonthlyCost * 12;
  const optimizedAnnualCost = optimizedMonthlyCost * 12;
  const annualSavings = monthlySavings * 12;
  if (![currentAnnualCost, optimizedAnnualCost, annualSavings].every(Number.isFinite)) {
    throw new CostEngineError("NUMERIC_OVERFLOW", "Aggregate annual costs are too large to calculate safely.");
  }
  const breakdown = results.reduce((aggregate, result) => {
    for (const key of Object.keys(aggregate) as (keyof OptimizationAttribution)[]) aggregate[key] += result.breakdown[key];
    return aggregate;
  }, emptyBreakdown());
  const attributed = Object.values(breakdown).reduce((sum, value) => sum + value, 0);
  if (Math.abs(attributed - monthlySavings) > Math.max(1e-8, currentMonthlyCost * 1e-10)) {
    throw new CostEngineError("NUMERIC_OVERFLOW", "Aggregate savings do not reconcile with per-workload results.");
  }
  const checkedDates = assumptions.catalog.map((model) => model.pricing.verifiedOn).filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date)).sort();
  const pricingCheckedOn = checkedDates.at(-1) ?? "unverified";
  const warnings = [
    "Quality levels are transparent heuristics, not equivalent-output guarantees or benchmark-derived pass thresholds.",
    "Cache estimates assume a 50% hit rate and use the catalog's shortest listed cache-write option where a write price exists.",
    "Batch eligibility is limited to published model-specific rates; batch and cache are combined only for OpenAI and Anthropic where their official pricing documents support stacking.",
    "The 20% committed-capacity option is an illustrative alternative scenario, not a provider quote or guaranteed saving.",
  ];
  return {
    totals: {
      currentMonthlyCost, optimizedMonthlyCost,
      currentAnnualCost, optimizedAnnualCost,
      monthlySavings, annualSavings,
      savingsPercent: currentMonthlyCost > 0 ? monthlySavings / currentMonthlyCost * 100 : 0,
    },
    workloads: results, breakdown, pricingVersion: "catalog-" + pricingCheckedOn, pricingCheckedOn,
    assumptions: [
      "All prices are USD per million tokens and use the catalog's standard rates.",
      "Cache hit-rate assumption: " + (assumptions.cacheHitRate * 100) + "%; eligible shared-prefix tokens only; writes use the shortest listed TTL.",
      "Routing shares are conservative task-level assumptions: " + (Object.entries(assumptions.routingPercentByTask) as [TaskType, number][]).map(([task, percent]) => task + " " + percent + "%").join(", ") + ".",
      "Committed capacity is evaluated as a separate 20% list-price scenario and is never stacked with cache or batch.",
    ],
    warnings,
  };
}












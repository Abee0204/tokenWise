import type { AIModel, TaskType, WorkloadInput } from "../types";

export type TaskQualityTier = "frontier" | "capable" | "economical" | "unrated";
export type OptimizationMethod = "model-downgrade" | "model-routing" | "prompt-caching" | "batch-processing" | "committed-capacity";
export type RecommendationStrategy = "keep-current" | "full-downgrade" | "partial-routing";

export type MoneyBreakdown = { input: number; output: number; total: number };
export type WorkloadBaseline = {
  workloadId: string;
  model: Pick<AIModel, "id" | "displayName" | "providerId">;
  monthlyTokens: { input: number; output: number };
  monthlyCost: MoneyBreakdown;
  annualCost: number;
};
export type AlternativeModel = {
  modelId: string; modelName: string; providerId: AIModel["providerId"];
  monthlyCost: number; inputPricePerMillion: number; outputPricePerMillion: number;
  qualityTier: TaskQualityTier; potentialMonthlySavings: number; tradeOff: string; reason: string;
};
export type OptimizationAttribution = Record<OptimizationMethod, number>;
export type WorkloadResult = {
  workload: WorkloadInput;
  currentModel: { id: string; name: string; providerId: AIModel["providerId"] };
  currentCost: number;
  strategy: RecommendationStrategy;
  recommendedModel: { id: string; name: string; providerId: AIModel["providerId"] } | null;
  routing: { currentModelSharePercent: number; alternateModelSharePercent: number; alternateModelId: string } | null;
  optimizedCost: number; monthlySavings: number; annualSavings: number; savingsPercent: number;
  breakdown: OptimizationAttribution; alternatives: AlternativeModel[]; explanation: string; tradeOffs: string[];
  unsupportedOptimizations: Partial<Record<"prompt-caching" | "batch-processing" | "model-routing" | "committed-capacity" | "context-window" | "pricing-condition", string>>;
  commitmentScenario: { monthlyCost: number; monthlySavings: number; discountPercent: number; hypothetical: true };
  segments: TrafficSegmentResult[];
};
export type TrafficSegmentResult = {
  modelId: string; providerId: AIModel["providerId"]; requests: number; inputTokens: number; outputTokens: number;
  execution: "real-time" | "batch" | "mixed"; caching: "estimated" | "not-applied"; cost: number;
};
export type EngineAssumptions = {
  cacheHitRate: number;
  cacheMinimumPrefixTokens: Partial<Record<AIModel["providerId"], number>>;
  routingPercentByTask: Record<TaskType, number>;
  commitmentDiscountPercent: number;
  catalog: readonly AIModel[];
};
export type EngineTotals = {
  currentMonthlyCost: number; optimizedMonthlyCost: number; currentAnnualCost: number; optimizedAnnualCost: number;
  monthlySavings: number; annualSavings: number; savingsPercent: number;
};
export type EngineResult = {
  totals: EngineTotals; workloads: WorkloadResult[]; breakdown: OptimizationAttribution;
  pricingVersion: string; pricingCheckedOn: string; assumptions: string[]; warnings: string[];
};
export type CostEngineErrorCode = "INVALID_WORKLOAD" | "MODEL_NOT_FOUND" | "MODEL_PROVIDER_MISMATCH" | "INVALID_PRICING" | "NUMERIC_OVERFLOW" | "CONTEXT_WINDOW_EXCEEDED" | "PRICING_CONDITION_UNSUPPORTED";
export class CostEngineError extends Error {
  readonly code: CostEngineErrorCode;
  constructor(code: CostEngineErrorCode, message: string) { super(message); this.name = "CostEngineError"; this.code = code; }
}



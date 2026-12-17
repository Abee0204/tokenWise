import type { AIModel, WorkloadInput } from "../types";
import { CostEngineError, type MoneyBreakdown, type WorkloadBaseline } from "./types";

const TOKENS_PER_MILLION = 1_000_000;
function assertFiniteNonNegative(value: number, label: string): void {
  if (!Number.isFinite(value) || value < 0) throw new CostEngineError("INVALID_WORKLOAD", label + " must be a finite non-negative number.");
}
export function calculateBaseline(workload: WorkloadInput, model: AIModel): WorkloadBaseline {
  assertFiniteNonNegative(workload.monthlyRequests, "Monthly requests");
  assertFiniteNonNegative(workload.averageInputTokens, "Average input tokens");
  assertFiniteNonNegative(workload.averageOutputTokens, "Average output tokens");
  if (model.pricing.standardPricingMaxInputTokens !== undefined
    && workload.averageInputTokens > model.pricing.standardPricingMaxInputTokens) {
    throw new CostEngineError("PRICING_CONDITION_UNSUPPORTED", "The workload exceeds the verified standard-price prompt threshold for " + model.displayName + "; this catalog does not model its higher long-prompt rates.");
  }
  const inputRate = model.pricing.inputPricePerMillionTokens;
  const outputRate = model.pricing.outputPricePerMillionTokens;
  assertFiniteNonNegative(inputRate, "Input price");
  assertFiniteNonNegative(outputRate, "Output price");
  const inputTokens = workload.monthlyRequests * workload.averageInputTokens;
  const outputTokens = workload.monthlyRequests * workload.averageOutputTokens;
  const cost: MoneyBreakdown = {
    input: inputTokens / TOKENS_PER_MILLION * inputRate,
    output: outputTokens / TOKENS_PER_MILLION * outputRate,
    total: 0,
  };
  cost.total = cost.input + cost.output;
  const annualCost = cost.total * 12;
  if (![inputTokens, outputTokens].every(Number.isSafeInteger)
    || ![cost.input, cost.output, cost.total, annualCost].every(Number.isFinite)) {
    throw new CostEngineError("NUMERIC_OVERFLOW", "This workload is too large to calculate safely.");
  }
  return { workloadId: workload.id, model: { id: model.id, displayName: model.displayName, providerId: model.providerId }, monthlyTokens: { input: inputTokens, output: outputTokens }, monthlyCost: cost, annualCost };
}
export function calculateMonthlyCost(inputTokens: number, outputTokens: number, inputRate: number, outputRate: number): MoneyBreakdown {
  for (const [value, label] of [[inputTokens, "Input tokens"], [outputTokens, "Output tokens"], [inputRate, "Input rate"], [outputRate, "Output rate"]] as const) assertFiniteNonNegative(value, label);
  const input = inputTokens / TOKENS_PER_MILLION * inputRate;
  const output = outputTokens / TOKENS_PER_MILLION * outputRate;
  const total = input + output;
  if (![input, output, total].every(Number.isFinite)) throw new CostEngineError("NUMERIC_OVERFLOW", "Calculated cost overflowed.");
  return { input, output, total };
}


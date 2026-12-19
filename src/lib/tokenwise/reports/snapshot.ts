import { z } from "zod";
import { AI_PROVIDER_IDS, QUALITY_REQUIREMENTS, TASK_TYPES, type WorkloadInput } from "../types";
import type { EngineResult } from "../engine/types";
import { workloadSchema, workloadsSchema } from "../workload-schema";

const { id: _id, ...inputShape } = workloadSchema.shape;
void _id;
const publicInput = z.strictObject(inputShape);
export const reportRequestSchema = z.strictObject({
  creationKey: z.uuid(), publish: z.literal(true),
  workloads: z.array(publicInput).min(1).max(10),
}).transform((value, ctx) => {
  const parsed = workloadsSchema.safeParse({ workloads: value.workloads.map((w, i) => ({ ...w, id: `workload-${i + 1}` })) });
  if (!parsed.success) { ctx.addIssue({ code: "custom", message: "Invalid workloads." }); return z.NEVER; }
  return { creationKey: value.creationKey, workloads: parsed.data.workloads };
});

const finite = z.number().finite();
const amount = finite.nonnegative();
const label = z.string().min(1).max(120).regex(/^[\p{L}\p{N} ._:/()+-]+$/u);
const model = z.object({ id: label, name: label, providerId: z.enum(AI_PROVIDER_IDS) });
const input = z.object({
  providerId: z.enum(AI_PROVIDER_IDS), modelId: label, monthlyRequests: amount,
  averageInputTokens: amount, averageOutputTokens: amount, taskType: z.enum(TASK_TYPES),
  qualityRequirement: z.enum(QUALITY_REQUIREMENTS), repeatedPrefixPercent: finite.min(0).max(100),
  batchEligiblePercent: finite.min(0).max(100),
});
const breakdown = z.object({
  "model-downgrade": finite, "model-routing": finite, "prompt-caching": finite,
  "batch-processing": finite, "committed-capacity": finite,
});
const alternative = z.object({
  modelId: label, modelName: label, providerId: z.enum(AI_PROVIDER_IDS),
  monthlyCost: amount, inputPricePerMillion: amount, outputPricePerMillion: amount,
  qualityTier: z.enum(["frontier", "capable", "economical", "unrated"]), potentialMonthlySavings: amount,
});
const publicText = z.string().min(1).max(2000);
export const publicSnapshotSchema = z.object({
  format: z.literal("tokenwise-public-v1"),
  pricingVersion: label, pricingCheckedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  totals: z.object({
    currentMonthlyCost: amount, optimizedMonthlyCost: amount, monthlySavings: amount,
    annualSavings: amount, savingsPercent: finite.min(0).max(100),
  }),
  breakdown,
  workloads: z.array(z.object({
    input, currentModel: model, recommendedModel: model.nullable(),
    strategy: z.enum(["keep-current", "full-downgrade", "partial-routing"]),
    currentCost: amount, optimizedCost: amount, monthlySavings: amount, breakdown,
    alternatives: z.array(alternative).max(10),
    routing: z.object({ currentModelSharePercent: finite.min(0).max(100),
      alternateModelSharePercent: finite.min(0).max(100), alternateModelId: label }).nullable(),
  })).min(1).max(10),
  assumptions: z.array(publicText).max(30), warnings: z.array(publicText).max(30),
});
export type PublicSnapshot = z.infer<typeof publicSnapshotSchema>;

export function publicWorkload(w: WorkloadInput) {
  return {
    providerId: w.providerId, modelId: w.modelId, monthlyRequests: w.monthlyRequests,
    averageInputTokens: w.averageInputTokens, averageOutputTokens: w.averageOutputTokens,
    taskType: w.taskType, qualityRequirement: w.qualityRequirement,
    repeatedPrefixPercent: w.repeatedPrefixPercent, batchEligiblePercent: w.batchEligiblePercent,
  };
}

// Construct the public shape explicitly. Workload IDs and free-text fields never enter it.
export function makePublicSnapshot(result: EngineResult): PublicSnapshot {
  return publicSnapshotSchema.parse({
    format: "tokenwise-public-v1", pricingVersion: result.pricingVersion, pricingCheckedOn: result.pricingCheckedOn,
    totals: {
      currentMonthlyCost: result.totals.currentMonthlyCost, optimizedMonthlyCost: result.totals.optimizedMonthlyCost,
      monthlySavings: result.totals.monthlySavings, annualSavings: result.totals.annualSavings,
      savingsPercent: result.totals.savingsPercent,
    },
    breakdown: result.breakdown,
    workloads: result.workloads.map((w) => ({
      input: publicWorkload(w.workload), currentModel: w.currentModel, recommendedModel: w.recommendedModel,
      strategy: w.strategy, currentCost: w.currentCost, optimizedCost: w.optimizedCost,
      monthlySavings: w.monthlySavings, breakdown: w.breakdown, routing: w.routing,
      alternatives: w.alternatives.map((a) => ({
        modelId: a.modelId, modelName: a.modelName, providerId: a.providerId, monthlyCost: a.monthlyCost,
        inputPricePerMillion: a.inputPricePerMillion, outputPricePerMillion: a.outputPricePerMillion,
        qualityTier: a.qualityTier, potentialMonthlySavings: a.potentialMonthlySavings,
      })),
    })),
    // Engine defaults produce these messages from fixed text and enumerated task types.
    assumptions: result.assumptions, warnings: result.warnings,
  });
}

export const publicReportSchema = z.object({
  id: z.uuid(), createdAt: z.iso.datetime({ offset: true }), snapshot: publicSnapshotSchema,
});
export type PublicReport = z.infer<typeof publicReportSchema>;

import { z } from "zod";
import { AI_PROVIDER_IDS, QUALITY_REQUIREMENTS, TASK_TYPES, type WorkloadInput } from "./types";
import { isModelForProvider } from "./model-catalog";

// Browser CSP blocks Zod's dynamic Function probe. Use its interpreter there.
if (typeof window !== "undefined") z.config({ jitless: true });

const finiteNumber = z.union([z.string(), z.number()]).transform((value) =>
  typeof value === "number" ? value : value.trim() === "" ? Number.NaN : Number(value),
).pipe(z.number({ error: "Enter a number." }).finite("Enter a finite number."));

const nonNegativeInteger = finiteNumber.pipe(z.number().int("Enter a whole number.").min(0, "Must be zero or greater."));
const percentage = finiteNumber.pipe(z.number().min(0, "Must be at least 0%.").max(100, "Must be 100% or less."));
const providerDraft = z.union([z.enum(AI_PROVIDER_IDS), z.literal("")]);
const taskDraft = z.union([z.enum(TASK_TYPES), z.literal("")]);
const qualityDraft = z.union([z.enum(QUALITY_REQUIREMENTS), z.literal("")]);

export const workloadSchema = z.object({
  id: z.string().min(1, "Workload ID is required."),
  providerId: providerDraft.pipe(z.enum(AI_PROVIDER_IDS, { error: "Choose a provider." })),
  modelId: z.string().min(1, "Choose a model."),
  monthlyRequests: finiteNumber.pipe(z.number().int("Enter a whole number.").min(1, "Enter at least 1 request.")),
  averageInputTokens: nonNegativeInteger,
  averageOutputTokens: nonNegativeInteger,
  taskType: taskDraft.pipe(z.enum(TASK_TYPES, { error: "Choose a task type." })),
  qualityRequirement: qualityDraft.pipe(z.enum(QUALITY_REQUIREMENTS, { error: "Choose a quality requirement." })),
  repeatedPrefixPercent: percentage,
  batchEligiblePercent: percentage,
}).superRefine((workload, context) => {
  if (!isModelForProvider(workload.modelId, workload.providerId)) {
    context.addIssue({ code: "custom", path: ["modelId"], message: "Choose a model from the selected provider." });
  }
  if (workload.averageInputTokens === 0 && workload.averageOutputTokens === 0) {
    context.addIssue({ code: "custom", path: ["averageInputTokens"], message: "Enter input or output tokens for this workload." });
  }
});

export const workloadsSchema = z.object({ workloads: z.array(workloadSchema).min(1, "Keep at least one workload.") }).superRefine(({ workloads }, context) => {
  const ids = new Set<string>();
  workloads.forEach((workload, index) => {
    if (ids.has(workload.id)) {
      context.addIssue({ code: "custom", path: ["workloads", index, "id"], message: "Workload IDs must be unique." });
    }
    ids.add(workload.id);
  });
});
export type WorkloadFormValues = z.input<typeof workloadsSchema>;
export type ValidatedWorkloads = { workloads: WorkloadInput[] };

const savedWorkloadSchema = z.object({
  id: z.string().min(1),
  providerId: providerDraft,
  modelId: z.string(),
  monthlyRequests: z.union([z.string(), z.number()]),
  averageInputTokens: z.union([z.string(), z.number()]),
  averageOutputTokens: z.union([z.string(), z.number()]),
  taskType: taskDraft,
  qualityRequirement: qualityDraft,
  repeatedPrefixPercent: z.union([z.string(), z.number()]),
  batchEligiblePercent: z.union([z.string(), z.number()]),
});

export const savedDraftSchema = z.object({
  version: z.literal(1),
  workloads: z.array(savedWorkloadSchema).min(1),
}).superRefine(({ workloads }, context) => {
  const ids = new Set<string>();
  workloads.forEach((workload, index) => {
    if (ids.has(workload.id)) {
      context.addIssue({ code: "custom", path: ["workloads", index, "id"], message: "Saved workload IDs must be unique." });
    }
    ids.add(workload.id);
  });
});
export type SavedWorkloadDraft = z.infer<typeof savedWorkloadSchema>;

export const STORAGE_KEY = "tokenwise:calculator-draft";
export const STORAGE_VERSION = 1;

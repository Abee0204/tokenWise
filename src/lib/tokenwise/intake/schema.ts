import { z } from "zod";
import { MODEL_CATALOG, isModelForProvider } from "../model-catalog";
import { AI_PROVIDER_IDS, QUALITY_REQUIREMENTS, TASK_TYPES } from "../types";

export const intakeRequestSchema = z.object({
  description: z.string().max(4000).trim().min(1),
}).strict();

const modelIds = MODEL_CATALOG.map((model) => model.id) as [string, ...string[]];
const quantity = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const percent = z.number().min(0).max(100);
const shortText = z.string().trim().min(1).max(240);

function field<T extends z.ZodType>(value: T) {
  return z.object({
    value: value.nullable(),
    source: z.enum(["explicit", "inferred", "unresolved"]),
    explanation: shortText.nullable(),
  }).strict();
}

export const extractedWorkloadSchema = z.object({
  providerId: field(z.enum(AI_PROVIDER_IDS)),
  modelId: field(z.enum(modelIds)),
  monthlyRequests: field(quantity.min(1)),
  averageInputTokens: field(quantity),
  averageOutputTokens: field(quantity),
  taskType: field(z.enum(TASK_TYPES)),
  qualityRequirement: field(z.enum(QUALITY_REQUIREMENTS)),
  repeatedPrefixPercent: field(percent),
  batchEligiblePercent: field(percent),
}).strict().superRefine((workload, ctx) => {
  for (const [name, item] of Object.entries(workload)) {
    if ((item.source === "unresolved") !== (item.value === null)) {
      ctx.addIssue({ code: "custom", path: [name], message: "Source and value disagree." });
    }
    if (item.source === "inferred" && !item.explanation) {
      ctx.addIssue({ code: "custom", path: [name], message: "Inferences require an explanation." });
    }
  }
  for (const name of ["monthlyRequests", "averageInputTokens", "averageOutputTokens", "repeatedPrefixPercent", "batchEligiblePercent"] as const) {
    if (workload[name].source === "inferred") {
      ctx.addIssue({ code: "custom", path: [name], message: "Quantities must be explicit or unresolved." });
    }
  }
  if (workload.modelId.source === "inferred") {
    ctx.addIssue({ code: "custom", path: ["modelId"], message: "Ambiguous models require selection." });
  }
  if (workload.modelId.value && (!workload.providerId.value || !isModelForProvider(workload.modelId.value, workload.providerId.value))) {
    ctx.addIssue({ code: "custom", path: ["modelId"], message: "Model and provider must match." });
  }
  if (workload.averageInputTokens.value === 0 && workload.averageOutputTokens.value === 0) {
    ctx.addIssue({ code: "custom", path: ["averageInputTokens"], message: "At least one token count must be positive." });
  }
});

export const extractionSchema = z.object({
  workloads: z.array(extractedWorkloadSchema).min(1).max(10),
  assumptions: z.array(shortText).max(10),
  warnings: z.array(shortText).max(10),
}).strict();

const valueSchema = z.object({
  providerId: z.enum(AI_PROVIDER_IDS).nullable(),
  modelId: z.enum(modelIds).nullable(),
  monthlyRequests: quantity.min(1).nullable(),
  averageInputTokens: quantity.nullable(),
  averageOutputTokens: quantity.nullable(),
  taskType: z.enum(TASK_TYPES).nullable(),
  qualityRequirement: z.enum(QUALITY_REQUIREMENTS).nullable(),
  repeatedPrefixPercent: percent.nullable(),
  batchEligiblePercent: percent.nullable(),
}).strict();

const inferenceField = z.enum(["providerId", "taskType", "qualityRequirement"]);
export const providerExtractionSchema = z.object({
  workloads: z.array(valueSchema.extend({
    inferredFields: z.array(z.object({
      field: inferenceField,
      explanation: shortText,
    }).strict()).max(3),
  }).strict()).min(1).max(10),
  assumptions: z.array(shortText).max(10),
  warnings: z.array(shortText).max(10),
}).strict();

// A compact grammar for the provider. Bounds, identifiers and cross-field rules
// remain enforced by the application schemas.
const string = { type: "string" };
const nullableString = { type: ["string", "null"] };
const nullableNumber = { type: ["number", "null"] };
const object = (properties: Record<string, unknown>) => ({
  type: "object", properties, required: Object.keys(properties), additionalProperties: false,
});
const array = (items: unknown) => ({ type: "array", items });

export const extractionJsonSchema = object({
  workloads: array(object({
    providerId: nullableString, modelId: nullableString,
    monthlyRequests: nullableNumber, averageInputTokens: nullableNumber,
    averageOutputTokens: nullableNumber, taskType: nullableString,
    qualityRequirement: nullableString, repeatedPrefixPercent: nullableNumber,
    batchEligiblePercent: nullableNumber,
    inferredFields: array(object({ field: string, explanation: string })),
  })),
  assumptions: array(string), warnings: array(string),
});

export function validateProviderExtraction(input: unknown) {
  const data = providerExtractionSchema.parse(input);
  const workloads = data.workloads.map(({ inferredFields, ...values }) => {
    const inferences = new Map(inferredFields.map(({ field, explanation }) => [field, explanation]));
    if (inferences.size !== inferredFields.length || inferredFields.some(({ field }) => values[field] === null)) {
      throw new Error("Inconsistent inference metadata.");
    }
    return Object.fromEntries(Object.entries(values).map(([name, value]) => {
      const explanation = inferences.get(name as z.infer<typeof inferenceField>);
      return [name, { value, source: value === null ? "unresolved" : explanation ? "inferred" : "explicit", explanation: explanation ?? null }];
    }));
  });
  return extractionSchema.parse({ ...data, workloads });
}

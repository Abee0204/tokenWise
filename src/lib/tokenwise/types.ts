export const AI_PROVIDER_IDS = [
  "openai",
  "anthropic",
  "google-gemini",
  "mistral",
  "deepseek",
  "together-ai",
] as const;

export type AIProviderId = (typeof AI_PROVIDER_IDS)[number];

export type AIProvider = {
  id: AIProviderId;
  name: string;
  description: string;
};

export type ModelQualityTier = "flagship" | "mid-tier" | "smallest";

export type ModelCategory =
  | "general-purpose"
  | "reasoning"
  | "fast"
  | "open-weight";

export type FeatureAvailability = "supported" | "not-supported" | "unverified";

export type PromptCacheWriteOption = {
  label: string;
  pricePerMillionTokens: number;
};

export type ModelPricing = {
  currency: "USD";
  inputPricePerMillionTokens: number;
  outputPricePerMillionTokens: number;
  promptCaching: {
    availability: FeatureAvailability;
    readPricePerMillionTokens: number | null;
    writeOptions: PromptCacheWriteOption[];
    notes: string[];
  };
  batch: {
    availability: FeatureAvailability;
    inputPricePerMillionTokens: number | null;
    outputPricePerMillionTokens: number | null;
    notes: string[];
  };
  restrictions: string[];
  pricingSourceUrl: string;
  verifiedOn: string;
};

export type AIModel = {
  id: string;
  apiModelId: string;
  displayName: string;
  providerId: AIProviderId;
  category: ModelCategory;
  qualityTier: ModelQualityTier;
  pricing: ModelPricing;
};

export const TASK_TYPES = [
  "Chat",
  "Classification / Extraction",
  "Summarisation",
  "Code generation",
  "RAG / Q&A",
  "Agentic / Multi-step",
] as const;

export type TaskType = (typeof TASK_TYPES)[number];

export const QUALITY_REQUIREMENTS = [
  "Must stay frontier",
  "Good enough is fine",
  "Cheapest that works",
] as const;

export type QualityRequirement = (typeof QUALITY_REQUIREMENTS)[number];

/** A normalized workload payload ready for a future deterministic cost engine. */
export type WorkloadInput = {
  id: string;
  providerId: AIProviderId;
  modelId: string;
  monthlyRequests: number;
  averageInputTokens: number;
  averageOutputTokens: number;
  taskType: TaskType;
  qualityRequirement: QualityRequirement;
  repeatedPrefixPercent: number;
  batchEligiblePercent: number;
};

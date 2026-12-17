import type { AIModel, AIProvider, AIProviderId } from "./types";

export const AI_PROVIDERS = [
  { id: "openai", name: "OpenAI", description: "OpenAI API models" },
  { id: "anthropic", name: "Anthropic", description: "Claude API models" },
  { id: "google-gemini", name: "Google Gemini", description: "Gemini Developer API models" },
  { id: "mistral", name: "Mistral", description: "Mistral hosted inference models" },
  { id: "deepseek", name: "DeepSeek", description: "DeepSeek first-party API models" },
  { id: "together-ai", name: "Together AI", description: "Hosted open-weight models through Together AI" },
] as const satisfies readonly AIProvider[];

const VERIFIED_ON = "2026-12-17";
const OPENAI_PRICING = "https://developers.openai.com/api/docs/pricing";
const ANTHROPIC_PRICING = "https://platform.claude.com/docs/en/about-claude/pricing";
const GEMINI_PRICING = "https://ai.google.dev/gemini-api/docs/pricing";
const MISTRAL_PRICING = "https://docs.mistral.ai/inference/pricing?currency=usd";
const DEEPSEEK_PRICING = "https://api-docs.deepseek.com/quick_start/pricing/";
const TOGETHER_PRICING = "https://www.together.ai/pricing";

function model(input: AIModel): AIModel {
  return input;
}

export const MODEL_CATALOG = [
  model({
    id: "openai:gpt-6.3-astra",
    apiModelId: "gpt-6.3-astra",
    displayName: "GPT-6.3 Astra",
    providerId: "openai",
    category: "reasoning",
    qualityTier: "flagship",
    pricing: {
      currency: "USD",
      inputPricePerMillionTokens: 8,
      outputPricePerMillionTokens: 40,
      promptCaching: {
        availability: "supported",
        readPricePerMillionTokens: 0.4,
        writeOptions: [
          { label: "30-minute cache write", pricePerMillionTokens: 10 },
          { label: "12-hour cache write", pricePerMillionTokens: 20 },
        ],
        notes: ["Prompt cache rates are listed for the standard service tier."],
      },
      batch: {
        availability: "supported",
        inputPricePerMillionTokens: 4,
        outputPricePerMillionTokens: 20,
        notes: ["Batch prices are the published Batch/Flex rates; eligible requests complete asynchronously."],
      },
      restrictions: ["Regional processing and FedRAMP can add 10%.", "Standard rate shown; long-context and service-tier pricing may differ."],
      pricingSourceUrl: OPENAI_PRICING,
      verifiedOn: VERIFIED_ON,
    },
  }),
  model({
    id: "openai:gpt-6.1-terra",
    apiModelId: "gpt-6.1-terra",
    displayName: "GPT-6.1 Terra",
    providerId: "openai",
    category: "general-purpose",
    qualityTier: "mid-tier",
    pricing: {
      currency: "USD",
      inputPricePerMillionTokens: 1,
      outputPricePerMillionTokens: 5,
      promptCaching: {
        availability: "supported",
        readPricePerMillionTokens: 0.05,
        writeOptions: [
          { label: "30-minute cache write", pricePerMillionTokens: 1.25 },
          { label: "12-hour cache write", pricePerMillionTokens: 2.5 },
        ],
        notes: ["Prompt cache rates are listed for the standard service tier."],
      },
      batch: {
        availability: "supported",
        inputPricePerMillionTokens: 0.5,
        outputPricePerMillionTokens: 2.5,
        notes: ["Batch prices are the published Batch/Flex rates."],
      },
      restrictions: ["Regional processing and FedRAMP can add 10%."],
      pricingSourceUrl: OPENAI_PRICING,
      verifiedOn: VERIFIED_ON,
    },
  }),
  model({
    id: "openai:gpt-6-luna",
    apiModelId: "gpt-6-luna",
    displayName: "GPT-6 Luna",
    providerId: "openai",
    category: "fast",
    qualityTier: "smallest",
    pricing: {
      currency: "USD",
      inputPricePerMillionTokens: 0.1,
      outputPricePerMillionTokens: 0.5,
      promptCaching: {
        availability: "supported",
        readPricePerMillionTokens: 0.01,
        writeOptions: [
          { label: "30-minute cache write", pricePerMillionTokens: 0.125 },
          { label: "12-hour cache write", pricePerMillionTokens: 0.25 },
        ],
        notes: ["Prompt cache rates are listed for the standard service tier."],
      },
      batch: {
        availability: "supported",
        inputPricePerMillionTokens: 0.05,
        outputPricePerMillionTokens: 0.25,
        notes: ["Batch prices are the published Batch/Flex rates."],
      },
      restrictions: ["Regional processing and FedRAMP can add 10%."],
      pricingSourceUrl: OPENAI_PRICING,
      verifiedOn: VERIFIED_ON,
    },
  }),
  model({
    id: "anthropic:claude-fable-5-2",
    apiModelId: "claude-fable-5-2",
    displayName: "Claude Fable 5.2",
    providerId: "anthropic",
    category: "reasoning",
    qualityTier: "flagship",
    pricing: {
      currency: "USD",
      inputPricePerMillionTokens: 8,
      outputPricePerMillionTokens: 40,
      promptCaching: {
        availability: "supported",
        readPricePerMillionTokens: 0.2,
        writeOptions: [
          { label: "5-minute cache write", pricePerMillionTokens: 10 },
          { label: "1-hour cache write", pricePerMillionTokens: 16 },
        ],
        notes: ["Minimum cacheable prompt length is 512 tokens."],
      },
      batch: {
        availability: "supported",
        inputPricePerMillionTokens: 4,
        outputPricePerMillionTokens: 20,
        notes: ["Message Batches receive a 50% discount on input and output token rates."],
      },
      restrictions: ["1M context window is available at standard prices for this model."],
      pricingSourceUrl: ANTHROPIC_PRICING,
      verifiedOn: VERIFIED_ON,
    },
  }),
  model({
    id: "anthropic:claude-opus-5-5",
    apiModelId: "claude-opus-5-5",
    displayName: "Claude Opus 5.5",
    providerId: "anthropic",
    category: "reasoning",
    qualityTier: "mid-tier",
    pricing: {
      currency: "USD",
      inputPricePerMillionTokens: 4,
      outputPricePerMillionTokens: 20,
      promptCaching: {
        availability: "supported",
        readPricePerMillionTokens: 0.2,
        writeOptions: [
          { label: "5-minute cache write", pricePerMillionTokens: 5 },
          { label: "1-hour cache write", pricePerMillionTokens: 8 },
        ],
        notes: ["Minimum cacheable prompt length is 512 tokens."],
      },
      batch: {
        availability: "supported",
        inputPricePerMillionTokens: 2,
        outputPricePerMillionTokens: 10,
        notes: ["Message Batches receive a 50% discount on input and output token rates."],
      },
      restrictions: ["1M context window is available at standard prices for this model."],
      pricingSourceUrl: ANTHROPIC_PRICING,
      verifiedOn: VERIFIED_ON,
    },
  }),
  model({
    id: "anthropic:claude-sonnet-5-5",
    apiModelId: "claude-sonnet-5-5",
    displayName: "Claude Sonnet 5.5",
    providerId: "anthropic",
    category: "general-purpose",
    qualityTier: "mid-tier",
    pricing: {
      currency: "USD",
      inputPricePerMillionTokens: 2,
      outputPricePerMillionTokens: 10,
      promptCaching: {
        availability: "supported",
        readPricePerMillionTokens: 0.1,
        writeOptions: [
          { label: "5-minute cache write", pricePerMillionTokens: 2.5 },
          { label: "1-hour cache write", pricePerMillionTokens: 4 },
        ],
        notes: ["Minimum cacheable prompt length is 512 tokens."],
      },
      batch: {
        availability: "supported",
        inputPricePerMillionTokens: 1,
        outputPricePerMillionTokens: 5,
        notes: ["Message Batches receive a 50% discount on input and output token rates."],
      },
      restrictions: ["1M context window is available at standard prices for this model."],
      pricingSourceUrl: ANTHROPIC_PRICING,
      verifiedOn: VERIFIED_ON,
    },
  }),
  model({
    id: "anthropic:claude-haiku-5-5",
    apiModelId: "claude-haiku-5-5",
    displayName: "Claude Haiku 5.5",
    providerId: "anthropic",
    category: "fast",
    qualityTier: "smallest",
    pricing: {
      currency: "USD",
      inputPricePerMillionTokens: 0.1,
      outputPricePerMillionTokens: 0.5,
      promptCaching: {
        availability: "supported",
        readPricePerMillionTokens: 0.01,
        writeOptions: [
          { label: "5-minute cache write", pricePerMillionTokens: 0.125 },
          { label: "1-hour cache write", pricePerMillionTokens: 0.2 },
        ],
        notes: ["For prompts over 100,000 tokens, input/output and cache prices are higher; see pricing source."],
      },
      batch: {
        availability: "supported",
        inputPricePerMillionTokens: 0.05,
        outputPricePerMillionTokens: 0.25,
        notes: ["Batch prices shown are for prompts up to 100,000 tokens; larger prompts use a separate rate."],
      },
      restrictions: ["Input price $0.10 applies through 100,000 prompt tokens; above that, standard input is $0.50 per million."],
      pricingSourceUrl: ANTHROPIC_PRICING,
      verifiedOn: VERIFIED_ON,
    },
  }),
  model({
    id: "google-gemini:gemini-4-carbon",
    apiModelId: "gemini-4-carbon",
    displayName: "Gemini 4 Carbon",
    providerId: "google-gemini",
    category: "reasoning",
    qualityTier: "flagship",
    pricing: {
      currency: "USD",
      inputPricePerMillionTokens: 4,
      outputPricePerMillionTokens: 20,
      promptCaching: {
        availability: "supported",
        readPricePerMillionTokens: 0.2,
        writeOptions: [],
        notes: ["Implicit caching only; explicit caching is not supported. Separate cache storage charges may apply."],
      },
      batch: {
        availability: "supported",
        inputPricePerMillionTokens: 2,
        outputPricePerMillionTokens: 10,
        notes: ["Paid tier batch rates shown; batch pricing is 50% below standard."],
      },
      restrictions: ["Paid tier only. Output price includes thinking tokens.", "Google lists a Gemini 4 cache pricing change starting January 12, 2027."],
      pricingSourceUrl: GEMINI_PRICING,
      verifiedOn: VERIFIED_ON,
    },
  }),
  model({
    id: "google-gemini:gemini-4-neon",
    apiModelId: "gemini-4-neon",
    displayName: "Gemini 4 Neon",
    providerId: "google-gemini",
    category: "general-purpose",
    qualityTier: "mid-tier",
    pricing: {
      currency: "USD",
      inputPricePerMillionTokens: 3,
      outputPricePerMillionTokens: 15,
      promptCaching: {
        availability: "supported",
        readPricePerMillionTokens: 0.15,
        writeOptions: [],
        notes: ["Implicit caching only; explicit caching is not supported. Separate cache storage charges may apply."],
      },
      batch: {
        availability: "supported",
        inputPricePerMillionTokens: 1.5,
        outputPricePerMillionTokens: 7.5,
        notes: ["Paid tier batch rates shown; batch pricing is 50% below standard."],
      },
      restrictions: ["Paid tier only. Output price includes thinking tokens.", "Google lists a Gemini 4 cache pricing change starting January 12, 2027."],
      pricingSourceUrl: GEMINI_PRICING,
      verifiedOn: VERIFIED_ON,
    },
  }),
  model({
    id: "google-gemini:gemini-4-hydrogen",
    apiModelId: "gemini-4-hydrogen",
    displayName: "Gemini 4 Hydrogen",
    providerId: "google-gemini",
    category: "fast",
    qualityTier: "smallest",
    pricing: {
      currency: "USD",
      inputPricePerMillionTokens: 1.5,
      outputPricePerMillionTokens: 7.5,
      promptCaching: {
        availability: "supported",
        readPricePerMillionTokens: 0.075,
        writeOptions: [],
        notes: ["Implicit caching only; explicit caching is not supported. Separate cache storage charges may apply."],
      },
      batch: {
        availability: "supported",
        inputPricePerMillionTokens: 0.75,
        outputPricePerMillionTokens: 3.75,
        notes: ["Paid tier batch rates shown; batch pricing is 50% below standard."],
      },
      restrictions: ["Output price includes thinking tokens.", "Google lists a Gemini 4 cache pricing change starting January 12, 2027."],
      pricingSourceUrl: GEMINI_PRICING,
      verifiedOn: VERIFIED_ON,
    },
  }),
  model({
    id: "mistral:mistral-large-4-0",
    apiModelId: "mistral-large-4-0",
    displayName: "Mistral Large 4",
    providerId: "mistral",
    category: "reasoning",
    qualityTier: "flagship",
    pricing: {
      currency: "USD",
      inputPricePerMillionTokens: 0.7,
      outputPricePerMillionTokens: 2.1,
      promptCaching: {
        availability: "supported",
        readPricePerMillionTokens: 0.07,
        writeOptions: [],
        notes: ["Mistral documents cached reads at 10% of standard input when no model-specific cached rate is listed. No separate cache-write price is listed."],
      },
      batch: {
        availability: "supported",
        inputPricePerMillionTokens: 0.35,
        outputPricePerMillionTokens: 1.05,
        notes: ["Batch requests receive a 50% discount."],
      },
      restrictions: ["Regional inference adds a 10% premium."],
      pricingSourceUrl: MISTRAL_PRICING,
      verifiedOn: VERIFIED_ON,
    },
  }),
  model({
    id: "mistral:mistral-small-4-0-26-03",
    apiModelId: "mistral-small-4-0-26-03",
    displayName: "Mistral Small 4",
    providerId: "mistral",
    category: "general-purpose",
    qualityTier: "mid-tier",
    pricing: {
      currency: "USD",
      inputPricePerMillionTokens: 0.15,
      outputPricePerMillionTokens: 0.6,
      promptCaching: {
        availability: "supported",
        readPricePerMillionTokens: 0.015,
        writeOptions: [],
        notes: ["Mistral documents cached reads at 10% of standard input when no model-specific cached rate is listed. No separate cache-write price is listed."],
      },
      batch: {
        availability: "supported",
        inputPricePerMillionTokens: 0.075,
        outputPricePerMillionTokens: 0.3,
        notes: ["Batch requests receive a 50% discount."],
      },
      restrictions: ["Regional inference adds a 10% premium."],
      pricingSourceUrl: MISTRAL_PRICING,
      verifiedOn: VERIFIED_ON,
    },
  }),
  model({
    id: "mistral:ministral-3-3b-25-12",
    apiModelId: "ministral-3b-2512",
    displayName: "Ministral 3 (3B)",
    providerId: "mistral",
    category: "fast",
    qualityTier: "smallest",
    pricing: {
      currency: "USD",
      inputPricePerMillionTokens: 0.1,
      outputPricePerMillionTokens: 0.1,
      promptCaching: {
        availability: "supported",
        readPricePerMillionTokens: 0.01,
        writeOptions: [],
        notes: ["The provider lists a cached-input price; it does not list a separate cache-write price."],
      },
      batch: {
        availability: "supported",
        inputPricePerMillionTokens: 0.05,
        outputPricePerMillionTokens: 0.05,
        notes: ["Batch requests receive a 50% discount."],
      },
      restrictions: ["Regional inference adds a 10% premium."],
      pricingSourceUrl: MISTRAL_PRICING,
      verifiedOn: VERIFIED_ON,
    },
  }),
  model({
    id: "deepseek:deepseek-v4-pro",
    apiModelId: "deepseek-v4-pro",
      displayName: "DeepSeek V4 Pro (legacy alias)",
    providerId: "deepseek",
    category: "reasoning",
    qualityTier: "mid-tier",
    pricing: {
      currency: "USD",
      inputPricePerMillionTokens: 0.3,
      outputPricePerMillionTokens: 1.2,
      promptCaching: {
        availability: "supported",
        readPricePerMillionTokens: 0.006,
        writeOptions: [],
        notes: ["Disk prompt cache is automatic. Cache pricing varies by peak/off-peak period."],
      },
      batch: {
        availability: "unverified",
        inputPricePerMillionTokens: null,
        outputPricePerMillionTokens: null,
        notes: ["The official DeepSeek model-pricing page does not publish a batch price or clear batch-API availability for this model."],
      },
      restrictions: ["As of the December 2026 provider notice, requests using this legacy ID route to V4.1 Flash and are billed at Flash rates until V4.1 Pro launches.", "Flash rates shown are peak rates; off-peak rates are $0.15 input, $0.60 output, and $0.003 cache hit per million tokens."],
      pricingSourceUrl: DEEPSEEK_PRICING,
      verifiedOn: VERIFIED_ON,
    },
  }),
  model({
    id: "deepseek:deepseek-flash",
    apiModelId: "deepseek-flash",
    displayName: "DeepSeek V4.1 Flash (current target)",
    providerId: "deepseek",
    category: "fast",
    qualityTier: "smallest",
    pricing: {
      currency: "USD",
      inputPricePerMillionTokens: 0.3,
      outputPricePerMillionTokens: 1.2,
      promptCaching: {
        availability: "supported",
        readPricePerMillionTokens: 0.006,
        writeOptions: [],
        notes: ["Disk prompt cache is automatic. Cache pricing varies by peak/off-peak period."],
      },
      batch: {
        availability: "unverified",
        inputPricePerMillionTokens: null,
        outputPricePerMillionTokens: null,
        notes: ["The official DeepSeek model-pricing page does not publish a batch price or clear batch-API availability for this model."],
      },
      restrictions: ["Rates above are peak rates; off-peak rates are $0.15 input, $0.60 output, and $0.003 cache hit per million tokens."],
      pricingSourceUrl: DEEPSEEK_PRICING,
      verifiedOn: VERIFIED_ON,
    },
  }),
  model({
    id: "together-ai:qwen4-max",
    apiModelId: "Qwen/Qwen4-Max",
    displayName: "Qwen4 Max (Together AI)",
    providerId: "together-ai",
    category: "reasoning",
    qualityTier: "flagship",
    pricing: {
      currency: "USD",
      inputPricePerMillionTokens: 1.5,
      outputPricePerMillionTokens: 4.5,
      promptCaching: {
        availability: "supported",
        readPricePerMillionTokens: 0.075,
        writeOptions: [],
        notes: ["Together lists cached-input pricing, but no separate cache-write price."],
      },
      batch: {
        availability: "unverified",
        inputPricePerMillionTokens: null,
        outputPricePerMillionTokens: null,
        notes: ["Together Batch Inference runs serverless models, but its 50% discount applies only to selected models; this model's discount eligibility was not verified."],
      },
      restrictions: ["Together AI is the inference provider for this Qwen-family open-weight model.", "The Together general pricing table lists $1.50/$4.50 and $0.075 cached; the model detail page also displays $1.43/$4.28 and $0.0713 cached. Catalog uses the list table pending clarification of the discrepancy."],
      pricingSourceUrl: TOGETHER_PRICING,
      verifiedOn: VERIFIED_ON,
    },
  }),
  model({
    id: "together-ai:qwen3-8-flash",
    apiModelId: "Qwen/Qwen3.8-Flash",
    displayName: "Qwen3.8 Flash (Together AI)",
    providerId: "together-ai",
    category: "general-purpose",
    qualityTier: "mid-tier",
    pricing: {
      currency: "USD",
      inputPricePerMillionTokens: 0.15,
      outputPricePerMillionTokens: 0.47,
      promptCaching: {
        availability: "unverified",
        readPricePerMillionTokens: null,
        writeOptions: [],
        notes: ["The official model page does not list a cached-input rate."],
      },
      batch: {
        availability: "unverified",
        inputPricePerMillionTokens: null,
        outputPricePerMillionTokens: null,
        notes: ["Together Batch Inference runs serverless models, but its 50% discount applies only to selected models; this model's discount eligibility was not verified."],
      },
      restrictions: ["Together AI is the inference provider for this Qwen-family model."],
      pricingSourceUrl: TOGETHER_PRICING,
      verifiedOn: VERIFIED_ON,
    },
  }),
  model({
    id: "together-ai:qwen3-5-9b",
    apiModelId: "Qwen/Qwen3.5-9B",
    displayName: "Qwen3.5 9B (Together AI)",
    providerId: "together-ai",
    category: "fast",
    qualityTier: "smallest",
    pricing: {
      currency: "USD",
      inputPricePerMillionTokens: 0.17,
      outputPricePerMillionTokens: 0.25,
      promptCaching: {
        availability: "unverified",
        readPricePerMillionTokens: null,
        writeOptions: [],
        notes: ["The official model page does not list a cached-input rate."],
      },
      batch: {
        availability: "unverified",
        inputPricePerMillionTokens: null,
        outputPricePerMillionTokens: null,
        notes: ["Together Batch Inference runs serverless models, but its 50% discount applies only to selected models; this model's discount eligibility was not verified."],
      },
      restrictions: ["Together AI is the inference provider for this Qwen-family model."],
      pricingSourceUrl: TOGETHER_PRICING,
      verifiedOn: VERIFIED_ON,
    },
  }),
  model({
    id: "together-ai:deepseek-v4-1-flash-1214",
    apiModelId: "deepseek-ai/DeepSeek-V4.1-Flash-1214",
    displayName: "DeepSeek V4.1 Flash 1214 (Together AI)",
    providerId: "together-ai",
    category: "open-weight",
    qualityTier: "mid-tier",
    pricing: {
      currency: "USD",
      inputPricePerMillionTokens: 0.24,
      outputPricePerMillionTokens: 0.96,
      promptCaching: {
        availability: "supported",
        readPricePerMillionTokens: 0.0048,
        writeOptions: [],
        notes: ["Together documents automatic best-effort prompt caching; no separate cache-write price is listed."],
      },
      batch: {
        availability: "unverified",
        inputPricePerMillionTokens: null,
        outputPricePerMillionTokens: null,
        notes: ["Together Batch Inference runs serverless models, but its 50% discount applies only to selected models; this model's discount eligibility was not verified."],
      },
      restrictions: ["Hosted by Together AI; the upstream model is MIT licensed.", "Rates are Together AI rates, not DeepSeek first-party API rates."],
      pricingSourceUrl: TOGETHER_PRICING,
      verifiedOn: VERIFIED_ON,
    },
  }),
] as const satisfies readonly AIModel[];

export function getProvider(providerId: AIProviderId): AIProvider {
  return AI_PROVIDERS.find((provider) => provider.id === providerId) ?? AI_PROVIDERS[0];
}

export function getModelsForProvider(providerId: AIProviderId): AIModel[] {
  return MODEL_CATALOG.filter((entry) => entry.providerId === providerId);
}

export function isModelForProvider(modelId: string, providerId: AIProviderId): boolean {
  return MODEL_CATALOG.some((entry) => entry.id === modelId && entry.providerId === providerId);
}

export function getModel(modelId: string): AIModel | undefined {
  return MODEL_CATALOG.find((entry) => entry.id === modelId);
}

export function getDefaultModelId(providerId: AIProviderId): string {
  return getModelsForProvider(providerId)[0]?.id ?? "";
}

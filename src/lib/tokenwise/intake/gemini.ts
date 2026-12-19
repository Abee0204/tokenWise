import { ApiError, GoogleGenAI } from "@google/genai";
import { buildSystemPrompt } from "./prompt";
import { extractionJsonSchema, validateProviderExtraction } from "./schema";
import { IntakeError, type IntakeExtraction } from "./types";

export const DEFAULT_GEMINI_MODEL = "gemini-3.1-flash-lite";
export const REQUEST_TIMEOUT_MS = 25_000;
export const MAX_OUTPUT_TOKENS = 8192;

export type GeminiConfig = { apiKey: string; model: string };
export type GenerateText = (description: string, config: GeminiConfig, signal: AbortSignal) => Promise<string | undefined>;
export type GenerationResult = { text: string | undefined; usage: unknown };
export type GenerateResponse = (description: string, config: GeminiConfig, signal: AbortSignal) => Promise<GenerationResult>;

// Only fixed labels are logged. Provider messages can contain request data.
function diagnosticCategory(error: unknown) {
  const message = error instanceof Error ? error.message : "";
  if (/api.key|credential/i.test(message)) return "credentials";
  if (/schema|grammar|complexity/i.test(message)) return "schema";
  if (/temperature|generation.config|thinking.config/i.test(message)) return "generation-config";
  if (/model.*(not found|not supported|unavailable)/i.test(message)) return "model";
  if (/fetch failed/i.test(message)) return "fetch";
  return "unclassified";
}

export const generateGeminiResponse: GenerateResponse = async (description, config, signal) => {
  const client = new GoogleGenAI({
    apiKey: config.apiKey,
    vertexai: false,
    httpOptions: { timeout: REQUEST_TIMEOUT_MS, retryOptions: { attempts: 1 } },
  });
  const response = await client.models.generateContent({
    model: config.model,
    contents: [{ role: "user", parts: [{ text: JSON.stringify({ description }) }] }],
    config: {
      systemInstruction: buildSystemPrompt(),
      responseMimeType: "application/json",
      responseJsonSchema: extractionJsonSchema,
      maxOutputTokens: MAX_OUTPUT_TOKENS,
      candidateCount: 1,
      automaticContinuation: false,
      abortSignal: signal,
    },
  });
  return { text: response.text, usage: response.usageMetadata };
};

// Used by isolated adapter tests. The route uses the budgeted generator.
export const generateGeminiText: GenerateText = async (...args) => (await generateGeminiResponse(...args)).text;

export function parseExtraction(text: string | undefined): IntakeExtraction {
  if (!text?.trim()) throw new IntakeError("EMPTY_RESPONSE", 502, "The model returned no extraction. Please use manual input.");
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new IntakeError("INVALID_RESPONSE", 502, "The model returned invalid JSON. Please use manual input.");
  }
  try {
    return validateProviderExtraction(json);
  } catch {
    throw new IntakeError("INVALID_RESPONSE", 502, "The extraction could not be validated. Please use manual input.");
  }
}

export async function extractWorkloads(
  description: string,
  config: GeminiConfig,
  generate: GenerateText,
): Promise<IntakeExtraction> {
  const signal = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  try {
    return parseExtraction(await generate(description, config, signal));
  } catch (error) {
    if (process.env.NODE_ENV === "development" && process.env.GEMINI_DIAGNOSTICS === "true") {
      const cause = error instanceof Error ? error.cause : undefined;
      const code = typeof cause === "object" && cause !== null && "code" in cause ? String(cause.code) : "";
      const safeCode = /^(ENOTFOUND|EAI_AGAIN|ECONNRESET|ECONNREFUSED|ETIMEDOUT|CERT_HAS_EXPIRED|UNABLE_TO_VERIFY_LEAF_SIGNATURE|SELF_SIGNED_CERT_IN_CHAIN|DEPTH_ZERO_SELF_SIGNED_CERT|UND_ERR_CONNECT_TIMEOUT|UND_ERR_SOCKET)$/.test(code) ? code : "unclassified";
      console.warn("Gemini diagnostic", {
        kind: error instanceof ApiError ? "provider" : error instanceof TypeError ? "type-error" : error instanceof Error ? "error" : "unknown",
        status: error instanceof ApiError ? error.status : undefined,
        causeCode: safeCode,
        category: diagnosticCategory(error),
      });
    }
    if (error instanceof IntakeError) throw error;
    if (signal.aborted || (error instanceof Error && (error.name === "AbortError" || error.name === "TimeoutError"))) {
      throw new IntakeError("TIMEOUT", 504, "The extraction timed out. Please use manual input.");
    }
    if (error instanceof ApiError) {
      if (error.status === 401 || error.status === 403 || /API_KEY_INVALID|API key not valid/i.test(error.message)) {
        throw new IntakeError("INVALID_API_KEY", 503, "Gemini credentials were rejected. Check local configuration or use manual input.");
      }
      if (error.status === 429) throw new IntakeError("PROVIDER_RATE_LIMIT", 429, "Gemini rate limit reached. Please use manual input.");
      if (error.status === 404) throw new IntakeError("NOT_CONFIGURED", 503, "The configured Gemini model is unavailable.");
      throw new IntakeError("PROVIDER_ERROR", 502, "Gemini rejected or could not complete the extraction. Please use manual input.");
    }
    throw new IntakeError("NETWORK_ERROR", 502, "Gemini could not complete the request. Please use manual input.");
  }
}

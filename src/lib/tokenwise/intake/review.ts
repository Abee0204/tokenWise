import { isModelForProvider } from "../model-catalog";
import type { WorkloadFormValues } from "../workload-schema";
import type { WorkloadInput } from "../types";
import { extractionSchema } from "./schema";
import type { ExtractedWorkload, IntakeExtraction, IntakeErrorCode } from "./types";

export type ReviewDraft = WorkloadFormValues["workloads"][number];
export type ReviewField = keyof Omit<ReviewDraft, "id">;
export const REVIEW_FIELDS = [
  "providerId", "modelId", "taskType", "qualityRequirement", "monthlyRequests",
  "averageInputTokens", "averageOutputTokens", "repeatedPrefixPercent", "batchEligiblePercent",
] as const satisfies readonly ReviewField[];

export function toReviewDraft(workload: ExtractedWorkload): ReviewDraft {
  const providerId = workload.providerId.value ?? "";
  const modelId = providerId && workload.modelId.value && isModelForProvider(workload.modelId.value, providerId)
    ? workload.modelId.value : "";
  const numeric = (value: number | null) => value === null ? "" : String(value);
  return {
    id: "", providerId, modelId,
    taskType: workload.taskType.value ?? "", qualityRequirement: workload.qualityRequirement.value ?? "",
    monthlyRequests: numeric(workload.monthlyRequests.value),
    averageInputTokens: numeric(workload.averageInputTokens.value),
    averageOutputTokens: numeric(workload.averageOutputTokens.value),
    repeatedPrefixPercent: numeric(workload.repeatedPrefixPercent.value),
    batchEligiblePercent: numeric(workload.batchEligiblePercent.value),
  };
}

export function prepareImport(
  existing: ReviewDraft[], reviewed: ReviewDraft[], mode: "append" | "replace", makeId: () => string,
): ReviewDraft[] {
  const used = new Set(existing.map(({ id }) => id));
  const incoming = reviewed.map((draft) => {
    let id = makeId();
    while (used.has(id)) id = makeId();
    used.add(id);
    return { ...draft, id };
  });
  return mode === "append" ? [...existing, ...incoming] : incoming;
}

export function isAnalysisStale(analyzed: WorkloadInput[] | null, current: WorkloadInput[] | null) {
  return analyzed !== null && (current === null || JSON.stringify(analyzed) !== JSON.stringify(current));
}

const messages: Partial<Record<IntakeErrorCode, string>> = {
  DISABLED: "Gemini intake is available only in an enabled local development session. Use manual entry to continue.",
  NOT_CONFIGURED: "Gemini is not configured on this server. Use manual entry or check the local server configuration.",
  INVALID_API_KEY: "Gemini credentials were rejected. Check the local server configuration or enter workloads manually.",
  INVALID_REQUEST: "Enter a description of up to 4,000 characters.",
  BODY_TOO_LARGE: "The description is too large. Shorten it and try again.",
  LOCAL_RATE_LIMIT: "The local extraction limit was reached. Use manual entry or try again later.",
  PROVIDER_RATE_LIMIT: "Gemini is rate limited. Use manual entry or try again later.",
  TIMEOUT: "Extraction timed out. Your calculator data is unchanged.",
  RATE_LIMIT_UNAVAILABLE: "Extraction is temporarily unavailable. Your calculator data is unchanged. Use manual entry.",
  BUDGET_EXHAUSTED: "AI intake is temporarily unavailable until the daily UTC budget resets. Use manual entry to continue.",
  BUDGET_UNAVAILABLE: "AI intake is temporarily unavailable. Your calculator data is unchanged. Use manual entry.",
  NETWORK_ERROR: "Could not connect to Gemini. Your calculator data is unchanged.",
  PROVIDER_ERROR: "Gemini is unavailable. You can enter workloads manually.",
  EMPTY_RESPONSE: "Gemini returned no workloads. Use manual entry or revise the description.",
  INVALID_RESPONSE: "The extraction could not be validated. Use manual entry or revise the description.",
};

export class IntakeClientError extends Error {}

export async function requestExtraction(description: string, signal: AbortSignal, transport: typeof fetch = fetch): Promise<IntakeExtraction> {
  let response: Response;
  try {
    response = await transport("/api/intake", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ description }), signal,
    });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new IntakeClientError("Could not reach the extraction service. Your calculator data is unchanged.");
  }
  let body: unknown;
  try { body = await response.json(); } catch {
    if (response.status !== 429) throw new IntakeClientError("The extraction service returned an invalid response. Use manual entry.");
  }
  const code = typeof body === "object" && body !== null && "error" in body &&
    typeof body.error === "object" && body.error !== null && "code" in body.error ? String(body.error.code) : "";
  if (response.status === 429 && code === "BUDGET_EXHAUSTED") {
    throw new IntakeClientError(messages.BUDGET_EXHAUSTED);
  }
  if (response.status === 429) {
    const header = response.headers.get("Retry-After");
    const seconds = header && /^\d{1,5}$/.test(header) ? Number(header) : 0;
    const retry = seconds > 60 ? `in ${Math.ceil(seconds / 60)} minute(s)` : seconds > 0 ? `in ${seconds} second(s)` : "later";
    throw new IntakeClientError(`Extraction is rate limited. Try again ${retry}, or use manual entry.`);
  }
  if (!response.ok) {
    throw new IntakeClientError(messages[code as IntakeErrorCode] ?? "Extraction is unavailable. Use manual entry.");
  }
  const data = typeof body === "object" && body !== null && "ok" in body && body.ok === true && "data" in body ? body.data : undefined;
  const parsed = extractionSchema.safeParse(data);
  if (!parsed.success) throw new IntakeClientError(messages.INVALID_RESPONSE);
  return parsed.data;
}

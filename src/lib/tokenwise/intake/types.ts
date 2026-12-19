import type { z } from "zod";
import type { extractedWorkloadSchema, extractionSchema, intakeRequestSchema } from "./schema";

export type IntakeRequest = z.infer<typeof intakeRequestSchema>;
export type ExtractedWorkload = z.infer<typeof extractedWorkloadSchema>;
export type IntakeExtraction = z.infer<typeof extractionSchema>;

export type IntakeErrorCode =
  | "DISABLED" | "INVALID_REQUEST" | "BODY_TOO_LARGE" | "NOT_CONFIGURED"
  | "LOCAL_RATE_LIMIT" | "RATE_LIMITED" | "RATE_LIMIT_UNAVAILABLE" | "INVALID_API_KEY" | "PROVIDER_RATE_LIMIT"
  | "BUDGET_EXHAUSTED" | "BUDGET_UNAVAILABLE"
  | "TIMEOUT" | "NETWORK_ERROR" | "PROVIDER_ERROR" | "EMPTY_RESPONSE" | "INVALID_RESPONSE";

export type IntakeErrorResponse = {
  ok: false;
  error: { code: IntakeErrorCode; message: string };
};

export type IntakeResponse = { ok: true; data: IntakeExtraction } | IntakeErrorResponse;

export class IntakeError extends Error {
  constructor(public readonly code: IntakeErrorCode, public readonly status: number, message: string, public readonly retryAfterSeconds?: number) {
    super(message);
    this.name = "IntakeError";
  }
}

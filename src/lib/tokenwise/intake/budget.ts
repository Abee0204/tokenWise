import "server-only";
import { z } from "zod";
import { getSupabaseAdmin } from "../../supabase/server";
import { generateGeminiResponse, MAX_OUTPUT_TOKENS, type GenerateResponse, type GenerateText } from "./gemini";
import { IntakeError } from "./types";

export const DAILY_MAX_MICROUSD = 5_000_000;
// Standard paid text rates: one quarter of a microdollar per input token,
// six quarters per output token, including thinking. See PRICING_SOURCES.md.
const MODEL = "gemini-3.1-flash-lite";
const INPUT_LIMIT = 1_048_576;

function unavailable() {
  return new IntakeError("BUDGET_UNAVAILABLE", 503, "AI intake is temporarily unavailable. Manual entry remains available.");
}

export function readBudgetLimit(value: string | undefined): number {
  if (value === undefined) return DAILY_MAX_MICROUSD;
  if (!/^[1-9]\d*$/.test(value)) throw unavailable();
  const limit = Number(value);
  if (!Number.isSafeInteger(limit) || limit > DAILY_MAX_MICROUSD) throw unavailable();
  return limit;
}

export function textCost(input: number, output: number): number {
  if (![input, output].every((n) => Number.isSafeInteger(n) && n >= 0)) throw unavailable();
  const cost = (BigInt(input) + BigInt(6) * BigInt(output) + BigInt(3)) / BigInt(4);
  if (cost > BigInt(Number.MAX_SAFE_INTEGER)) throw unavailable();
  return Number(cost);
}

export function estimateMaximumCost(model: string, description: string): number {
  if (model !== MODEL || !description.trim() || description.length > 4000) throw unavailable();
  // The complete accepted text prompt (system, user and structured schema)
  // is bounded by the model's input limit. No tools, cached resources or
  // additional candidates are configured. Thinking shares the output limit.
  return textCost(INPUT_LIMIT, MAX_OUTPUT_TOKENS);
}

const count = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const details = z.array(z.object({ modality: z.string(), tokenCount: count.optional() }).strict()).optional();
const usageSchema = z.object({
  promptTokenCount: count, candidatesTokenCount: count, totalTokenCount: count,
  thoughtsTokenCount: count.optional(), toolUsePromptTokenCount: count.optional(),
  cachedContentTokenCount: count.optional(), initialPromptTokenCount: count.optional(),
  promptTokensDetails: details, candidatesTokensDetails: details,
  cacheTokensDetails: details, toolUsePromptTokensDetails: details,
  serviceTier: z.string().optional(), trafficType: z.string().optional(),
}).strict();

export function assessUsage(usage: unknown): { actual: number | null; accountingError: boolean } {
  if (usage == null) return { actual: null, accountingError: false };
  const parsed = usageSchema.safeParse(usage);
  if (!parsed.success) return { actual: null, accountingError: true };
  const u = parsed.data;
  const output = u.candidatesTokenCount + (u.thoughtsTokenCount ?? 0);
  const modalities = [u.promptTokensDetails, u.candidatesTokensDetails, u.cacheTokensDetails, u.toolUsePromptTokensDetails];
  const matches = (items: typeof u.promptTokensDetails, expected: number) => !items ||
    (items.every((item) => item.tokenCount !== undefined) &&
      items.reduce((sum, item) => sum + (item.tokenCount ?? 0), 0) === expected);
  if (!Number.isSafeInteger(output) || !Number.isSafeInteger(u.promptTokenCount + output) ||
    u.totalTokenCount !== u.promptTokenCount + output || (u.toolUsePromptTokenCount ?? 0) !== 0 ||
    (u.cachedContentTokenCount ?? 0) > u.promptTokenCount ||
    (u.initialPromptTokenCount !== undefined && u.initialPromptTokenCount !== u.promptTokenCount) ||
    modalities.some((items) => items?.some((item) => item.modality.toUpperCase() !== "TEXT")) ||
    !matches(u.promptTokensDetails, u.promptTokenCount) || !matches(u.candidatesTokensDetails, u.candidatesTokenCount) ||
    !matches(u.cacheTokensDetails, u.cachedContentTokenCount ?? 0) || !matches(u.toolUsePromptTokensDetails, 0) ||
    (u.serviceTier !== undefined && !["standard", "unspecified"].includes(u.serviceTier.toLowerCase())) ||
    u.trafficType !== undefined) return { actual: null, accountingError: true };
  try {
    return { actual: textCost(u.promptTokenCount, output),
      accountingError: u.promptTokenCount > INPUT_LIMIT || output > MAX_OUTPUT_TOKENS };
  } catch {
    return { actual: null, accountingError: true };
  }
}

const reservationSchema = z.object({
  status: z.enum(["reserved", "exhausted", "blocked"]),
  reservation_id: z.string().uuid().nullable(),
  remaining_microusd: count, reset_at: z.string().datetime({ offset: true }),
});
const reconciliationSchema = z.object({
  status: z.enum(["confirmed", "uncertain"]), accounting_error: z.boolean(),
});

type Reservation = z.infer<typeof reservationSchema>;
type Reconciliation = z.infer<typeof reconciliationSchema>;
type BudgetStore = {
  reserve: (maximum: number, limit: number) => Promise<Reservation>;
  reconcile: (id: string, actual: number | null, error: boolean) => Promise<Reconciliation>;
};

const databaseStore: BudgetStore = {
  async reserve(maximum, limit) {
    const client = getSupabaseAdmin();
    if (!client) throw unavailable();
    const { data, error } = await client.rpc("reserve_llm_budget", {
      p_max_microusd: maximum, p_limit_microusd: limit,
    }).abortSignal(AbortSignal.timeout(5000));
    const result = z.array(reservationSchema).length(1).safeParse(data);
    if (error || !result.success) throw unavailable();
    return result.data[0];
  },
  async reconcile(id, actual, accountingError) {
    const client = getSupabaseAdmin();
    if (!client) throw unavailable();
    const { data, error } = await client.rpc("reconcile_llm_budget", {
      p_reservation_id: id, p_actual_microusd: actual, p_accounting_error: accountingError,
    }).abortSignal(AbortSignal.timeout(5000));
    const result = z.array(reconciliationSchema).length(1).safeParse(data);
    if (error || !result.success) throw unavailable();
    return result.data[0];
  },
};

// Dependency injection keeps tests entirely offline.
export function createBudgetedGenerator(store: BudgetStore, generate: GenerateResponse,
  getLimit: () => number): GenerateText {
  return async (description, config, signal) => {
    const maximum = estimateMaximumCost(config.model, description);
    const limit = getLimit();
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > DAILY_MAX_MICROUSD) throw unavailable();
    let reservation: Reservation;
    try { reservation = await store.reserve(maximum, limit); } catch { throw unavailable(); }
    if (reservation.status === "exhausted") {
      const seconds = Math.max(1, Math.ceil((Date.parse(reservation.reset_at) - Date.now()) / 1000));
      throw new IntakeError("BUDGET_EXHAUSTED", 429,
        "AI intake is temporarily unavailable until the UTC budget resets. Use manual entry.", seconds);
    }
    if (reservation.status !== "reserved" || !reservation.reservation_id) throw unavailable();
    const id = reservation.reservation_id;
    let response;
    try {
      response = await generate(description, config, signal);
    } catch (error) {
      // Dispatch may have reached the provider. The reservation remains held
      // even if this bookkeeping call fails.
      try { await store.reconcile(id, null, false); } catch { /* reservation remains held */ }
      throw error;
    }
    const usage = assessUsage(response.usage);
    let result: Reconciliation;
    try { result = await store.reconcile(id, usage.actual, usage.accountingError); } catch { throw unavailable(); }
    if (result.accounting_error || result.status !== (usage.actual === null ? "uncertain" : "confirmed")) {
      throw unavailable();
    }
    return response.text;
  };
}

export const generateBudgetedText = createBudgetedGenerator(
  databaseStore, generateGeminiResponse, () => readBudgetLimit(process.env.GEMINI_DAILY_BUDGET_MICROUSD),
);

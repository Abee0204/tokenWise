import { DEFAULT_GEMINI_MODEL, extractWorkloads, type GenerateText } from "./gemini";
import { intakeRequestSchema } from "./schema";
import { IntakeError, type IntakeResponse } from "./types";
import { consumeRateLimit } from "../../security/rate-limit";
import { estimateMaximumCost, generateBudgetedText, readBudgetLimit } from "./budget";
import { allowsSameOriginPost } from "../../security/request-origin";
import { canonicalAppOrigin } from "../reports/metadata";
import { readSupabaseConfig } from "../../supabase/server";

const MAX_BODY_BYTES = 24_576;
const MAX_CONCURRENT = 2;
const loopback = (hostname: string) => ["localhost", "127.0.0.1", "[::1]"].includes(hostname.toLowerCase());

function localRequest(request: Request) {
  try {
    const url = new URL(request.url);
    const host = request.headers.get("host") ?? url.host;
    const hostUrl = new URL(`${url.protocol}//${host}`);
    if (!loopback(url.hostname) || !loopback(hostUrl.hostname) || hostUrl.host !== host) return false;
    const origin = request.headers.get("origin");
    if (origin && new URL(origin).origin !== hostUrl.origin) return false;
    const site = request.headers.get("sec-fetch-site");
    return !site || site === "same-origin" || site === "none";
  } catch {
    return false;
  }
}

export function intakeEnabled(request: Request, env: Record<string, string | undefined>) {
  if (env.GEMINI_INTAKE_ENABLED !== "true") return false;
  if (env.NODE_ENV === "development") return localRequest(request);
  return env.NODE_ENV === "production" && env.VERCEL === "1" && env.VERCEL_ENV === "production" &&
    env.GEMINI_PRODUCTION_ENABLED === "true" && !!canonicalAppOrigin(env.TOKENWISE_PUBLIC_URL) &&
    !!readSupabaseConfig(env) && Buffer.byteLength(env.RATE_LIMIT_SECRET?.trim() ?? "", "utf8") >= 32 &&
    !!env.GEMINI_DAILY_BUDGET_MICROUSD && !!env.GEMINI_MODEL?.trim() && allowsSameOriginPost(request, env);
}

async function readBody(request: Request): Promise<unknown> {
  const length = request.headers.get("content-length");
  if (length && (!/^\d+$/.test(length) || Number(length) > MAX_BODY_BYTES)) {
    throw new IntakeError("BODY_TOO_LARGE", 413, "Request body is too large.");
  }
  if (!request.body) throw new IntakeError("INVALID_REQUEST", 400, "A JSON description is required.");
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) {
        await reader.cancel();
        throw new IntakeError("BODY_TOO_LARGE", 413, "Request body is too large.");
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as unknown;
  } catch (error) {
    if (error instanceof IntakeError) throw error;
    throw new IntakeError("INVALID_REQUEST", 400, "Request body must be valid JSON.");
  } finally {
    reader.releaseLock();
  }
}

function json(body: IntakeResponse, status: number, retryAfterSeconds?: number) {
  return Response.json(body, { status, headers: {
    "Cache-Control": "no-store",
    ...(retryAfterSeconds ? { "Retry-After": String(retryAfterSeconds) } : {}),
  } });
}

// The per-process concurrency guard supplements the persistent rate limit.
export function createIntakeHandler(generate?: GenerateText, limit: typeof consumeRateLimit = consumeRateLimit) {
  let active = 0;
  return async function handle(request: Request) {
    try {
      if (!intakeEnabled(request, process.env)) {
        throw new IntakeError("DISABLED", 404, "Workload extraction is unavailable.");
      }
      const apiKey = process.env.GEMINI_API_KEY?.trim();
      const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
      if (!apiKey || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}$/.test(model)) {
        throw new IntakeError("NOT_CONFIGURED", 503, "Local Gemini configuration is missing or invalid.");
      }
      if (!generate || process.env.NODE_ENV === "production") readBudgetLimit(process.env.GEMINI_DAILY_BUDGET_MICROUSD);
      if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
        throw new IntakeError("INVALID_REQUEST", 415, "Content-Type must be application/json.");
      }
      const parsed = intakeRequestSchema.safeParse(await readBody(request));
      if (!parsed.success) throw new IntakeError("INVALID_REQUEST", 400, "Provide a nonempty description of at most 4,000 characters.");
      if (process.env.NODE_ENV === "production") estimateMaximumCost(model, parsed.data.description);
      if (active >= MAX_CONCURRENT) {
        throw new IntakeError("LOCAL_RATE_LIMIT", 429, "Extraction is busy. Try again shortly or use manual input.", 1);
      }
      active++;
      try {
        const decision = await limit(request, "gemini_intake");
        if (!decision) throw new IntakeError("RATE_LIMIT_UNAVAILABLE", 503, "Extraction is temporarily unavailable. Use manual input.");
        if (!decision.allowed) throw new IntakeError("RATE_LIMITED", 429, "Extraction limit reached. Please try again after the current window resets.", decision.retryAfterSeconds);
        const data = await extractWorkloads(parsed.data.description, { apiKey, model },
          process.env.NODE_ENV === "production" ? generateBudgetedText : generate ?? generateBudgetedText);
        return json({ ok: true, data }, 200);
      } finally {
        active--;
      }
    } catch (error) {
      const safe = error instanceof IntakeError ? error : new IntakeError("NETWORK_ERROR", 502, "Extraction is unavailable. Please use manual input.");
      return json({ ok: false, error: { code: safe.code, message: safe.message } }, safe.status, safe.retryAfterSeconds);
    }
  };
}

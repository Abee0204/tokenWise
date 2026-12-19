import "server-only";
import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { getSupabaseAdmin } from "../../supabase/server";
import type { Json } from "../../supabase/database.types";
import { consumeRateLimit } from "../../security/rate-limit";
import { optimizeWorkloads, CostEngineError } from "../engine";
import { makePublicSnapshot, publicReportSchema, publicWorkload, reportRequestSchema } from "./snapshot";
import { z } from "zod";

function reply(status: number, body: object, retry?: number) {
  return Response.json(body, { status, headers: {
    "Cache-Control": "no-store", ...(retry ? { "Retry-After": String(retry) } : {}),
  } });
}
async function readBody(request: Request): Promise<unknown> {
  const max = 32_768;
  const length = request.headers.get("content-length");
  if (length && (!/^\d+$/.test(length) || Number(length) > max)) throw new RangeError();
  if (!request.body) throw new SyntaxError();
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > max) { await reader.cancel(); throw new RangeError(); }
      chunks.push(value);
    }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks))) as unknown;
  } finally { reader.releaseLock(); }
}

export function createReportHandler(
  limit: typeof consumeRateLimit = consumeRateLimit,
  getClient: typeof getSupabaseAdmin = getSupabaseAdmin,
) {
  return async (request: Request) => {
    try {
      const origin = request.headers.get("origin");
      if (request.headers.get("sec-fetch-site") === "cross-site" ||
        (origin && origin !== new URL(request.url).origin)) return reply(403, { error: "FORBIDDEN" });
      if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
        return reply(415, { error: "INVALID_REQUEST" });
      }
      let body: unknown;
      try { body = await readBody(request); } catch (error) {
        return reply(error instanceof RangeError ? 413 : 400, { error: "INVALID_REQUEST" });
      }
      const parsed = reportRequestSchema.safeParse(body);
      if (!parsed.success) return reply(400, { error: "INVALID_REQUEST" });
      const decision = await limit(request, "report_creation");
      if (!decision) return reply(503, { error: "UNAVAILABLE" });
      if (!decision.allowed) return reply(429, { error: "RATE_LIMITED" }, decision.retryAfterSeconds);
      const client = getClient();
      if (!client) return reply(503, { error: "UNAVAILABLE" });
      let result;
      try { result = optimizeWorkloads(parsed.data.workloads); } catch (error) {
        if (error instanceof CostEngineError) return reply(400, { error: "INVALID_WORKLOADS" });
        throw error;
      }
      const snapshot = makePublicSnapshot(result);
      const inputs = parsed.data.workloads.map(publicWorkload);
      const id = randomUUID();
      const { error } = await client.from("reports").insert({
        id, creation_key: parsed.data.creationKey, workload_snapshot: inputs as Json,
        optimization_snapshot: snapshot as Json, current_monthly_cost: result.totals.currentMonthlyCost,
        optimized_monthly_cost: result.totals.optimizedMonthlyCost, monthly_savings: result.totals.monthlySavings,
        annual_savings: result.totals.annualSavings, pricing_version: result.pricingVersion, report_schema_version: 1,
      }).abortSignal(AbortSignal.timeout(5000));
      if (!error) return reply(201, { id, url: `/reports/${id}` });
      if (error.code !== "23505") return reply(503, { error: "UNAVAILABLE" });
      const existing = await client.from("reports").select("id,workload_snapshot")
        .eq("creation_key", parsed.data.creationKey).abortSignal(AbortSignal.timeout(5000)).single();
      if (existing.error || !existing.data) return reply(503, { error: "UNAVAILABLE" });
      if (!isDeepStrictEqual(existing.data.workload_snapshot, inputs)) return reply(409, { error: "CONFLICT" });
      return reply(200, { id: existing.data.id, url: `/reports/${existing.data.id}` });
    } catch { return reply(503, { error: "UNAVAILABLE" }); }
  };
}

// Read only the stored, versioned snapshot. Never consult the current price catalog.
export async function getPublicReport(id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const client = getSupabaseAdmin();
  if (!client) throw new Error("Reports unavailable");
  const { data, error } = await client.from("reports").select("id,created_at,optimization_snapshot,report_schema_version")
    .eq("id", id).abortSignal(AbortSignal.timeout(5000)).maybeSingle();
  if (error) throw new Error("Reports unavailable");
  if (!data || data.report_schema_version !== 1) return null;
  const parsed = publicReportSchema.safeParse({
    id: data.id, createdAt: data.created_at, snapshot: data.optimization_snapshot,
  });
  return parsed.success ? parsed.data : null;
}

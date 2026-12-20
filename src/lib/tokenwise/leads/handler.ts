import "server-only";
import { isDeepStrictEqual } from "node:util";
import { consumeRateLimit } from "../../security/rate-limit";
import { getSupabaseAdmin } from "../../supabase/server";
import type { Json } from "../../supabase/database.types";
import { optimizeWorkloads, CostEngineError } from "../engine";
import { leadIntentForSavings, leadRequestSchema, type LeadRequest } from "./schema";
import { createReportDelivery, type ReportEmailStatus } from "../email/delivery";
import { canonicalAppOrigin } from "../reports/metadata";
import { publishForLead } from "../reports/lead-publication";

const MAX_BODY_BYTES = 32_768;
type LeadRecord = {
  id: string; email: string; company: string | null; role: string | null;
  monthly_ai_spend_band: NonNullable<LeadRequest["spendBand"]> | null;
  intent: LeadRequest["intent"]; email_delivery_status: "not_requested" | "pending";
  report_snapshot: Json | null; publication_consent: boolean;
};

async function saveLead(lead: LeadRecord): Promise<"saved" | "conflict"> {
  const client = getSupabaseAdmin();
  if (!client) throw new Error("Unavailable");
  const { error } = await client.from("leads").insert(lead).select("id").abortSignal(AbortSignal.timeout(5000));
  if (!error) return "saved";
  if (error.code !== "23505") throw new Error("Unavailable");
  // The random submission UUID makes retries idempotent. Never overwrite a lead.
  const existing = await client.from("leads")
    .select("email,company,role,monthly_ai_spend_band,intent,email_delivery_status,report_snapshot,publication_consent")
    .eq("id", lead.id).abortSignal(AbortSignal.timeout(5000)).single();
  if (existing.error || !existing.data) throw new Error("Unavailable");
  const { id: _id, email_delivery_status: _status, ...expected } = lead;
  void _id;
  void _status;
  const { email_delivery_status: _existingStatus, ...existingDetails } = existing.data;
  void _existingStatus;
  return isDeepStrictEqual(existingDetails, expected) ? "saved" : "conflict";
}

function reply(status: number, code?: string, retryAfter?: number, emailStatus?: ReportEmailStatus) {
  return Response.json(code ? { ok: false, error: { code } } : { ok: true, status: "saved", ...(emailStatus ? { emailStatus } : {}) }, {
    status, headers: { "Cache-Control": "no-store", ...(retryAfter ? { "Retry-After": String(retryAfter) } : {}) },
  });
}

async function readJson(request: Request): Promise<unknown> {
  const length = request.headers.get("content-length");
  if (length && (!/^\d+$/.test(length) || Number(length) > MAX_BODY_BYTES)) throw new RangeError();
  if (!request.body) throw new SyntaxError();
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) { await reader.cancel(); throw new RangeError(); }
      chunks.push(value);
    }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks))) as unknown;
  } finally { reader.releaseLock(); }
}

export function createLeadHandler(
  limit: typeof consumeRateLimit = consumeRateLimit,
  persist: typeof saveLead = saveLead,
  deliver: ReturnType<typeof createReportDelivery> = createReportDelivery(),
  publish: typeof publishForLead = publishForLead,
  environment: Record<string, string | undefined> = process.env,
) {
  return async function POST(request: Request) {
    try {
      const origin = request.headers.get("origin");
      if (request.headers.get("sec-fetch-site") === "cross-site" ||
        (origin && origin !== new URL(request.url).origin)) return reply(403, "FORBIDDEN");
      if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
        return reply(415, "INVALID_REQUEST");
      }
      let body: unknown;
      try { body = await readJson(request); } catch (error) {
        return reply(error instanceof RangeError ? 413 : 400, "INVALID_REQUEST");
      }
      const parsed = leadRequestSchema.safeParse(body);
      if (!parsed.success) return reply(400, "INVALID_REQUEST");
      const decision = await limit(request, "lead_capture");
      if (!decision) return reply(503, "UNAVAILABLE");
      if (!decision.allowed) return reply(429, "RATE_LIMITED", decision.retryAfterSeconds);
      const data = parsed.data;
      const appOrigin = data.publishReport
        ? canonicalAppOrigin(environment.TOKENWISE_PUBLIC_URL, environment.NODE_ENV === "development") : null;
      if (data.publishReport && !appOrigin) return reply(503, "PUBLICATION_UNAVAILABLE");
      let result;
      try { result = optimizeWorkloads(data.workloads); } catch (error) {
        if (error instanceof CostEngineError) return reply(400, "INVALID_WORKLOADS");
        throw error;
      }
      if (leadIntentForSavings(result.totals.monthlySavings) !== data.intent) return reply(400, "INTENT_MISMATCH");
      // Only report requests retain a private, server-computed snapshot.
      const snapshot = data.intent === "save-report"
        ? JSON.parse(JSON.stringify({ workloads: data.workloads, result })) as Json : null;
      const outcome = await persist({
        id: data.submissionId, email: data.email, company: data.company ?? null, role: data.role ?? null,
        monthly_ai_spend_band: data.spendBand ?? null, intent: data.intent,
        email_delivery_status: data.intent === "save-report" ? "pending" : "not_requested",
        report_snapshot: snapshot, publication_consent: data.publishReport,
      });
      if (outcome === "conflict") return reply(409, "SUBMISSION_CONFLICT");
      if (data.intent !== "save-report") return reply(200);
      let reportUrl: string | undefined;
      if (data.publishReport && appOrigin) {
        const publication = await publish(request, data.submissionId, result, appOrigin);
        if (publication.kind === "limited") return reply(429, "PUBLICATION_RATE_LIMITED", publication.retryAfter);
        if (publication.kind !== "published") return reply(503, "PUBLICATION_UNAVAILABLE");
        reportUrl = publication.url;
      }
      let emailStatus: ReportEmailStatus;
      try { emailStatus = await deliver(data.submissionId, data.email, snapshot, reportUrl); } catch { emailStatus = "uncertain"; }
      return reply(200, undefined, undefined, emailStatus);
    } catch {
      return reply(503, "UNAVAILABLE");
    }
  };
}

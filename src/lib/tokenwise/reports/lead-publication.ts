import "server-only";
import { z } from "zod";
import { getSupabaseAdmin } from "../../supabase/server";
import type { Json } from "../../supabase/database.types";
import { consumeRateLimit } from "../../security/rate-limit";
import type { EngineResult } from "../engine/types";
import { makePublicSnapshot, publicWorkload } from "./snapshot";
import { publicReportUrl } from "./metadata";

type Publication = { kind: "published"; url: string } | { kind: "limited"; retryAfter: number } |
  { kind: "unavailable" };

// Only the lead's existing association can be reused. The RPC locks the lead,
// verifies snapshot equivalence, and creates the report and association together.
export async function publishForLead(
  request: Request, leadId: string, result: EngineResult, origin: string,
  limit: typeof consumeRateLimit = consumeRateLimit,
): Promise<Publication> {
  try {
    if (!publicReportUrl(leadId, origin)) return { kind: "unavailable" };
    const client = getSupabaseAdmin();
    if (!client || !z.uuid().safeParse(leadId).success) return { kind: "unavailable" };
    const existing = await client.from("leads").select("report_id").eq("id", leadId)
      .abortSignal(AbortSignal.timeout(5000)).single();
    if (existing.error || !existing.data) return { kind: "unavailable" };
    const allowCreate = !existing.data.report_id;
    if (allowCreate) {
      const decision = await limit(request, "report_creation");
      if (!decision) return { kind: "unavailable" };
      if (!decision.allowed) return { kind: "limited", retryAfter: decision.retryAfterSeconds };
    }
    const snapshot = makePublicSnapshot(result);
    const workloads = result.workloads.map((w) => publicWorkload(w.workload));
    const { data, error } = await client.rpc("publish_lead_report", {
      p_lead_id: leadId, p_workloads: workloads as Json, p_snapshot: snapshot as Json, p_allow_create: allowCreate,
    }).abortSignal(AbortSignal.timeout(5000));
    const url = !error && typeof data === "string" ? publicReportUrl(data, origin) : null;
    return url ? { kind: "published", url } : { kind: "unavailable" };
  } catch { return { kind: "unavailable" }; }
}

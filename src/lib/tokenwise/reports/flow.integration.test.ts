import { randomUUID } from "node:crypto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("../../supabase/server", () => ({ getSupabaseAdmin: () => ({ from: db.from }) }));
vi.mock("../../security/rate-limit", () => ({ consumeRateLimit: vi.fn() }));

import { PublicReportView } from "../../../components/reports/public-report-view";
import { formatMoney } from "../../../components/results/format";
import { optimizeWorkloads } from "../engine";
import { renderReportEmail } from "../email/report-template";
import { createLeadHandler } from "../leads/handler";
import { prepareImport, requestExtraction, toReviewDraft } from "../intake/review";
import { workloadsSchema } from "../workload-schema";
import { createReportHandler, getPublicReport } from "./service";
import { publicWorkload } from "./snapshot";

const explicit = <T,>(value: T) => ({ value, source: "explicit", explanation: null });
const allowed = async () => ({ allowed: true, remaining: 2, resetAt: "2099-01-01T00:00:00Z", retryAfterSeconds: 3600 });
const request = (path: string, body: unknown) => new Request("http://localhost" + path, {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
});

describe("cross-layer report flow", () => {
  it("keeps reviewed workload totals consistent in calculation, private email and immutable public rendering", async () => {
    const extracted = {
      providerId: explicit("openai"), modelId: explicit("openai:gpt-6.3-astra"),
      monthlyRequests: explicit(5000), averageInputTokens: explicit(1000), averageOutputTokens: explicit(500),
      taskType: { value: "Chat", source: "inferred", explanation: "Chat interface." },
      qualityRequirement: explicit("Cheapest that works"), repeatedPrefixPercent: explicit(0), batchEligiblePercent: explicit(0),
    };
    const transport = vi.fn(async () => Response.json({ ok: true, data: {
      workloads: [extracted, extracted], assumptions: [], warnings: [],
    } }));
    const extraction = await requestExtraction("Synthetic chat workloads", new AbortController().signal, transport);
    const drafts = extraction.workloads.map(toReviewDraft);
    drafts[1].monthlyRequests = "5000";
    let sequence = 0;
    const imported = prepareImport([], drafts, "append", () => `private-workload-${++sequence}`);
    const workloads = workloadsSchema.parse({ workloads: imported }).workloads;
    const calculated = optimizeWorkloads(workloads);
    expect(calculated.totals.monthlySavings).toBeGreaterThanOrEqual(50);
    expect(calculated.totals.monthlySavings).toBeLessThanOrEqual(1000);

    let privateSnapshot: unknown;
    let email: ReturnType<typeof renderReportEmail> | undefined;
    const lead = createLeadHandler(allowed, async (record) => {
      privateSnapshot = record.report_snapshot;
      return "saved";
    }, async (_id, _recipient, snapshot) => {
      email = renderReportEmail(snapshot);
      return "accepted";
    });
    const leadResponse = await lead(request("/api/leads", {
      submissionId: randomUUID(), email: "synthetic@example.com", intent: "save-report", consent: true, workloads,
    }));
    expect(leadResponse.status).toBe(200);
    expect(privateSnapshot).toMatchObject({ result: { totals: calculated.totals, breakdown: calculated.breakdown } });
    for (const value of [calculated.totals.currentMonthlyCost, calculated.totals.optimizedMonthlyCost,
      calculated.totals.monthlySavings, calculated.totals.annualSavings]) {
      expect(email?.text).toContain(formatMoney(value));
      expect(email?.html).toContain(formatMoney(value));
    }

    let stored: Record<string, unknown> | undefined;
    db.from.mockReturnValue({
      insert: (row: Record<string, unknown>) => ({ abortSignal: async () => { stored = row; return { error: null }; } }),
      select: () => ({ eq: () => ({ abortSignal: () => ({ maybeSingle: async () => ({
        data: { ...stored, created_at: "2024-03-01T12:00:00Z" }, error: null,
      }) }) }) }),
    });
    const create = createReportHandler(allowed);
    const response = await create(request("/api/reports", {
      creationKey: randomUUID(), publish: true, workloads: workloads.map(publicWorkload),
    }));
    expect(response.status).toBe(201);
    const { id } = await response.json();
    const report = await getPublicReport(id);
    expect(report?.snapshot.totals).toEqual({
      currentMonthlyCost: calculated.totals.currentMonthlyCost,
      optimizedMonthlyCost: calculated.totals.optimizedMonthlyCost,
      monthlySavings: calculated.totals.monthlySavings,
      annualSavings: calculated.totals.annualSavings,
      savingsPercent: calculated.totals.savingsPercent,
    });
    const breakdownTotal = Object.values(calculated.breakdown).reduce((sum, value) => sum + value, 0);
    expect(breakdownTotal).toBeCloseTo(calculated.totals.monthlySavings, 8);
    const html = renderToStaticMarkup(createElement(PublicReportView, { report: report! }));
    expect(html).toContain(formatMoney(calculated.totals.monthlySavings));
    expect(html).not.toContain("synthetic@example.com");
    expect(html).not.toContain("private-workload");
    // Later calculator edits cannot alter the stored report.
    workloads[0].monthlyRequests *= 2;
    expect(optimizeWorkloads(workloads).totals.monthlySavings).not.toBe(calculated.totals.monthlySavings);
    expect((await getPublicReport(id))?.snapshot.totals).toEqual(report?.snapshot.totals);
    expect(transport).toHaveBeenCalledTimes(1);
  });
});

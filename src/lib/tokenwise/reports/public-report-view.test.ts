import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PublicReportView } from "../../../components/reports/public-report-view";
import { optimizeWorkloads } from "../engine";
import { makePublicSnapshot, publicReportSchema } from "./snapshot";
import { publicReportMetadata } from "./metadata";

const workload = {
  id: "Confidential Company private@example.com", providerId: "openai" as const,
  modelId: "openai:gpt-6.3-astra", monthlyRequests: 10000, averageInputTokens: 1000,
  averageOutputTokens: 500, taskType: "Chat" as const, qualityRequirement: "Cheapest that works" as const,
  repeatedPrefixPercent: 0, batchEligiblePercent: 0,
};

function historicalReport() {
  const snapshot = makePublicSnapshot(optimizeWorkloads([workload]));
  snapshot.pricingVersion = "historic-catalog";
  snapshot.pricingCheckedOn = "2024-02-01";
  snapshot.totals.currentMonthlyCost = 120;
  snapshot.totals.optimizedMonthlyCost = 90;
  snapshot.totals.monthlySavings = 30;
  snapshot.totals.annualSavings = 360;
  snapshot.totals.savingsPercent = 25;
  snapshot.breakdown = { "model-downgrade": 30, "model-routing": 0, "prompt-caching": 0,
    "batch-processing": 0, "committed-capacity": 0 };
  return publicReportSchema.parse({ id: "123e4567-e89b-42d3-a456-426614174000",
    createdAt: "2024-03-01T12:00:00Z", snapshot });
}

describe("standalone public report", () => {
  it("renders stored historical values, dates and attribution without private fields", () => {
    const html = renderToStaticMarkup(createElement(PublicReportView, { report: historicalReport() }));
    for (const value of ["$120.00", "$90.00", "$30.00", "$360.00", "25.0%", "historic-catalog", "2024-02-01", "2024-03-01"]) {
      expect(html).toContain(value);
    }
    expect(html).toContain("Spend, on one scale");
    expect(html).toContain("Copy link");
    expect(html).toContain("Print / PDF");
    expect(html).toContain("Calculate a new report");
    expect(html).not.toContain("private@example.com");
    expect(html).not.toContain("Confidential Company");
    expect(html).not.toContain("Edit workload");
    expect(html.match(/<h1[ >]/g)).toHaveLength(1);
  });
  it("strips unknown private fields before rendering and rejects unknown versions", () => {
    const report = historicalReport();
    const parsed = publicReportSchema.parse({ ...report, email: "private@example.com",
      snapshot: { ...report.snapshot, company: "Secret Company" } });
    expect(renderToStaticMarkup(createElement(PublicReportView, { report: parsed }))).not.toContain("Secret Company");
    expect(publicReportSchema.safeParse({ ...report, snapshot: { ...report.snapshot, format: "v99" } }).success).toBe(false);
  });
  it("keeps social metadata generic and unindexed without invented image URLs", () => {
    expect(publicReportMetadata.robots).toMatchObject({ index: false, follow: false });
    expect(publicReportMetadata.twitter).toMatchObject({ card: "summary" });
    expect(JSON.stringify(publicReportMetadata)).not.toMatch(/private@example|https?:|historic-catalog/);
  });
});

import { describe, expect, it } from "vitest";
import { optimizeWorkloads } from "../engine";
import { canonicalAppOrigin, makePublicReportMetadata, reportPreviewUrl } from "./metadata";
import { comparisonWidths, formatPreviewMoney, formatPreviewPercent, PREVIEW_HEIGHT, PREVIEW_WIDTH } from "./preview-format";
import { makePublicSnapshot, publicReportSchema } from "./snapshot";

function fixture() {
  const snapshot = makePublicSnapshot(optimizeWorkloads([{
    id: "private-person@example.com", providerId: "openai", modelId: "openai:gpt-6.3-astra",
    monthlyRequests: 10000, averageInputTokens: 1000, averageOutputTokens: 500,
    taskType: "Chat", qualityRequirement: "Cheapest that works", repeatedPrefixPercent: 0, batchEligiblePercent: 0,
  }]));
  return publicReportSchema.parse({ id: "123e4567-e89b-42d3-a456-426614174000",
    createdAt: "2024-03-01T12:00:00Z", snapshot });
}

describe("report social previews", () => {
  it("uses stored historical figures and only public fields in metadata", () => {
    const report = fixture();
    report.snapshot.totals.annualSavings = 12345;
    report.snapshot.totals.savingsPercent = 25;
    const meta = makePublicReportMetadata(report, "https://tokenwise.example");
    expect(meta.description).toContain("$12,345.00");
    expect(meta.description).toContain("25.0%");
    expect(meta.openGraph).toMatchObject({ images: [{ url: `https://tokenwise.example/reports/${report.id}/preview`,
      width: 1200, height: 630 }] });
    expect(meta.twitter).toMatchObject({ card: "summary_large_image", images: [{ url: `https://tokenwise.example/reports/${report.id}/preview` }] });
    expect(JSON.stringify(meta)).not.toMatch(/private-person|example\.com|synthetic/);
    expect(meta.robots).toMatchObject({ index: false, follow: false });
    expect([PREVIEW_WIDTH, PREVIEW_HEIGHT]).toEqual([1200, 630]);
  });
  it("handles zero, tiny and large amounts without false savings or unbounded text", () => {
    const report = fixture();
    report.snapshot.totals.annualSavings = 0;
    expect(makePublicReportMetadata(report, null).description).toContain("no annual savings");
    expect(makePublicReportMetadata(report, null).twitter).toMatchObject({ card: "summary" });
    expect(formatPreviewMoney(0)).toBe("$0.00");
    expect(formatPreviewMoney(0.0001)).toBe("<$0.01");
    expect(formatPreviewMoney(1e100).length).toBeLessThan(16);
    expect(formatPreviewMoney(Infinity)).toBe("Unavailable");
    expect(formatPreviewPercent(0.01)).toBe("<0.1%");
    expect(comparisonWidths(0, 0)).toEqual({ current: 0, optimized: 0 });
    expect(comparisonWidths(100, 25)).toEqual({ current: 100, optimized: 25 });
  });
  it("requires a configured origin and valid UUID, rejecting unsafe URL components", () => {
    for (const url of [undefined, "", "http://example.com", "https://user:pass@example.com",
      "https://example.com/path", "https://example.com/?x=1", "https://example.com/#fragment", "//evil.example"]) {
      expect(canonicalAppOrigin(url)).toBeNull();
    }
    expect(canonicalAppOrigin("http://localhost:3000", true)).toBe("http://localhost:3000");
    expect(canonicalAppOrigin("http://localhost:3000")).toBeNull();
    expect(canonicalAppOrigin("https://tokenwise.example/")).toBe("https://tokenwise.example");
    expect(reportPreviewUrl("invalid", "https://tokenwise.example")).toBeNull();
    expect(reportPreviewUrl(fixture().id, null)).toBeNull();
  });
});

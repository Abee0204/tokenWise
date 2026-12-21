import "server-only";
import { z } from "zod";
import { canonicalAppOrigin, publicReportUrl } from "../reports/metadata";

const money = z.number().finite().nonnegative();
const shortText = z.string().max(4000);
const snapshotSchema = z.object({
  result: z.object({
    totals: z.object({
      currentMonthlyCost: money, optimizedMonthlyCost: money, monthlySavings: money,
      annualSavings: money, savingsPercent: money.max(100),
    }),
    workloads: z.array(z.object({
      currentModel: z.object({ name: shortText }),
      recommendedModel: z.object({ name: shortText }).nullable(),
      explanation: shortText,
      tradeOffs: z.array(shortText).max(20),
      breakdown: z.record(z.string(), z.number().finite()),
    })).min(1).max(10),
    pricingCheckedOn: shortText,
    warnings: z.array(shortText).max(100),
  }),
});

export function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char] ?? char);
}

const dollars = (value: number) => new Intl.NumberFormat("en-US", {
  style: "currency", currency: "USD", maximumFractionDigits: 2,
}).format(value);
const methodNames: Record<string, string> = {
  "model-downgrade": "Model selection", "model-routing": "Routing",
  "prompt-caching": "Prompt caching", "batch-processing": "Batch processing",
  "committed-capacity": "Committed capacity",
};

function checkedReportUrl(value: string | undefined) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    const origin = canonicalAppOrigin(url.origin, process.env.NODE_ENV === "development");
    const id = /^\/reports\/([^/]+)$/.exec(url.pathname)?.[1];
    if (!id || !origin || publicReportUrl(id, origin) !== value) throw new Error("Invalid report URL");
    return value;
  } catch { throw new Error("Invalid report URL"); }
}

export function renderReportEmail(snapshot: unknown, reportUrl?: string) {
  const link = checkedReportUrl(reportUrl);
  const { result } = snapshotSchema.parse(snapshot);
  const t = result.totals;
  const figures = [
    ["Current monthly cost", dollars(t.currentMonthlyCost)],
    ["Optimized monthly cost", dollars(t.optimizedMonthlyCost)],
    ["Estimated monthly savings", dollars(t.monthlySavings)],
    ["Estimated annual savings", dollars(t.annualSavings)],
    ["Estimated reduction", `${t.savingsPercent.toFixed(1)}%`],
  ];
  const workloads = result.workloads.map((w, index) => {
    const methods = Object.entries(w.breakdown).filter(([, amount]) => amount > 0)
      .map(([key, amount]) => `${methodNames[key] ?? key}: ${dollars(amount)}`);
    return [
      `Workload ${index + 1}: ${w.currentModel.name}`,
      `Recommended model: ${w.recommendedModel?.name ?? w.currentModel.name}`,
      w.explanation, ...methods, ...w.tradeOffs,
    ];
  });
  const disclaimer = "Savings are estimates based on published prices and quality heuristics. Actual bills and model performance may differ.";
  const text = [
    "TokenWise | AI cost analysis", "", ...figures.map(([label, value]) => `${label}: ${value}`),
    ...(link ? ["", "View full optimization report: " + link, "Anyone with the link can view this report."] : []),
    "", "Workload recommendations", ...workloads.flatMap((lines) => [...lines, ""]),
    disclaimer, `Pricing checked: ${result.pricingCheckedOn}`, ...result.warnings,
  ].join("\n");
  const html = `<!doctype html><html><body style="margin:0;background:#2C2018;color:#E8D4B9;font-family:Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:20px 8px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#382A20;border:1px solid #78604A"><tr><td style="padding:24px">
<p style="color:#A4A16A;font-size:14px;margin:0">TOKENWISE</p>
<h1 style="font-family:Georgia,serif;font-size:30px;color:#E8D4B9">Your AI cost analysis</h1>
${figures.map(([label, value]) => `<p style="margin:8px 0">${escapeHtml(label)} <strong style="font-family:Consolas,monospace">${escapeHtml(value)}</strong></p>`).join("")}
${link ? `<p style="margin:20px 0 6px"><a href="${escapeHtml(link)}" style="display:inline-block;background:#A4A16A;color:#2C2018;padding:12px 18px;font-weight:bold;text-decoration:none">View full optimization report</a></p><p style="color:#BBA78F">Anyone with the link can view this report.</p><p style="color:#E8D4B9;word-break:break-all">Copy this direct report URL:<br>${escapeHtml(link)}</p>` : ""}
<h2 style="font-family:Georgia,serif">Workload recommendations</h2>
${workloads.map((lines) => `<p style="border-top:1px solid #78604A;padding-top:12px">${lines.map(escapeHtml).join("<br>")}</p>`).join("")}
<h2 style="font-family:Georgia,serif">Limitations</h2>
<p style="color:#BBA78F">${escapeHtml(disclaimer)}<br>Pricing checked: ${escapeHtml(result.pricingCheckedOn)}</p>
${result.warnings.map((warning) => `<p style="color:#BBA78F">${escapeHtml(warning)}</p>`).join("")}
</td></tr></table></td></tr></table></body></html>`;
  return { subject: "Your TokenWise optimization report", html, text };
}

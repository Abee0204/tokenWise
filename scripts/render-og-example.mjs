import { createRequire } from "node:module";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { createElement } from "react";
import { createServer } from "vite";

// Render only a local synthetic example. No database or provider requests are made.
const require = createRequire(import.meta.url);
const { ImageResponse } = require("next/og");
const vite = await createServer({ configFile: false, logLevel: "silent",
  resolve: { alias: { "@": path.resolve("src") } }, server: { middlewareMode: true }, appType: "custom" });
try {
  const { optimizeWorkloads } = await vite.ssrLoadModule("/src/lib/tokenwise/engine/index.ts");
  const { makePublicSnapshot } = await vite.ssrLoadModule("/src/lib/tokenwise/reports/snapshot.ts");
  const { ReportPreview } = await vite.ssrLoadModule("/src/components/reports/report-preview.tsx");
  const { PREVIEW_WIDTH, PREVIEW_HEIGHT } = await vite.ssrLoadModule("/src/lib/tokenwise/reports/preview-format.ts");
  const snapshot = makePublicSnapshot(optimizeWorkloads([{
    id: "synthetic-example", providerId: "openai", modelId: "openai:gpt-6.3-astra",
    monthlyRequests: 10000, averageInputTokens: 1000, averageOutputTokens: 500,
    taskType: "Chat", qualityRequirement: "Cheapest that works", repeatedPrefixPercent: 0, batchEligiblePercent: 0,
  }]));
  const fonts = await Promise.all([
    ["Instrument", "InstrumentSerif-Regular.ttf"], ["Plex", "IBMPlexMono-Regular.ttf"],
  ].map(async ([name, file]) => ({ name, data: Uint8Array.from(await readFile(path.resolve("src/assets/og-fonts", file))).buffer,
    weight: 400, style: "normal" })));
  const image = new ImageResponse(createElement(ReportPreview, {
    report: { id: "123e4567-e89b-42d3-a456-426614174000", createdAt: "2024-03-01T12:00:00Z", snapshot },
  }), { width: PREVIEW_WIDTH, height: PREVIEW_HEIGHT, fonts });
  const bytes = await image.arrayBuffer();
  await mkdir("docs", { recursive: true });
  await writeFile("docs/og-preview-example.png", Buffer.from(bytes));
  console.log("Wrote docs/og-preview-example.png from a synthetic workload.");
} finally { await vite.close(); }

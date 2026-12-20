import { fork } from "node:child_process";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { cp, mkdir, rm, symlink, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { createServer as createVite } from "vite";

const check = (condition, message) => { if (!condition) throw new Error(message); };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

if (process.argv.includes("--fixture-server")) {
  const http = createServer();
  await new Promise((resolve) => http.listen(0, "localhost", resolve));
  const port = http.address().port;
  process.env.TOKENWISE_PUBLIC_URL = `http://localhost:${port}`;
  const { default: next } = await import("next");
  const app = next({ dev: true, dir: process.cwd(), hostname: "localhost", port });
  await app.prepare();
  const handle = app.getRequestHandler();
  http.on("request", (req, res) => void handle(req, res));
  process.send?.({ port });
} else {
  const root = path.resolve(".next");
  const workspace = path.join(root, `og-fixture-${randomUUID()}`);
  const ids = [
    "123e4567-e89b-42d3-a456-426614174000",
    "123e4567-e89b-42d3-a456-426614174001",
    "123e4567-e89b-42d3-a456-426614174002",
    "123e4567-e89b-42d3-a456-426614174003",
  ];
  await mkdir(workspace, { recursive: true });
  let server;
  try {
    const vite = await createVite({ configFile: false, logLevel: "silent", server: { middlewareMode: true }, appType: "custom" });
    let snapshot;
    try {
      const { optimizeWorkloads } = await vite.ssrLoadModule("/src/lib/tokenwise/engine/index.ts");
      const { makePublicSnapshot } = await vite.ssrLoadModule("/src/lib/tokenwise/reports/snapshot.ts");
      snapshot = makePublicSnapshot(optimizeWorkloads([{
        id: "private-person@example.com", providerId: "openai", modelId: "openai:gpt-6.3-astra",
        monthlyRequests: 10000, averageInputTokens: 1000, averageOutputTokens: 500,
        taskType: "Chat", qualityRequirement: "Cheapest that works", repeatedPrefixPercent: 0, batchEligiblePercent: 0,
      }]));
    } finally { await vite.close(); }
    const zero = structuredClone(snapshot);
    zero.totals = { currentMonthlyCost: 0, optimizedMonthlyCost: 0, monthlySavings: 0, annualSavings: 0, savingsPercent: 0 };
    const large = structuredClone(snapshot);
    large.totals = { currentMonthlyCost: 1e100, optimizedMonthlyCost: 5e99, monthlySavings: 5e99, annualSavings: 6e100, savingsPercent: 50 };
    for (const file of ["src", "public", "package.json", "tsconfig.json", "next.config.ts", "next-env.d.ts"]) {
      await cp(path.resolve(file), path.join(workspace, file), { recursive: true });
    }
    await symlink(path.resolve("node_modules"), path.join(workspace, "node_modules"), "junction");
    await writeFile(path.join(workspace, "src/lib/tokenwise/reports/cached-report.ts"), `
      const ids = ${JSON.stringify(ids)};
      const snapshots = ${JSON.stringify([snapshot, zero, large])};
      export async function readPublicReport(id: string) {
        const index = ids.indexOf(id);
        if (index === 3) throw new Error("Synthetic outage");
        if (index < 0) return null;
        return { id, createdAt: "2024-03-01T12:00:00Z", snapshot: snapshots[index] };
      }
    `);
    server = fork(new URL(import.meta.url), ["--fixture-server"], {
      cwd: workspace, windowsHide: true, stdio: ["ignore", "ignore", "pipe", "ipc"],
      env: { ...process.env, NODE_ENV: "development", NEXT_TELEMETRY_DISABLED: "1",
        GEMINI_INTAKE_ENABLED: "false", RESEND_ENABLED: "false", SUPABASE_URL: "", SUPABASE_SECRET_KEY: "",
        SUPABASE_SERVICE_ROLE_KEY: "", GEMINI_API_KEY: "", RESEND_API_KEY: "" },
    });
    server.stderr.resume();
    const { port } = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Fixture startup timed out")), 120000);
      server.once("message", (message) => { clearTimeout(timer); resolve(message); });
      server.once("exit", () => { clearTimeout(timer); reject(new Error("Fixture server exited")); });
    });
    const origin = `http://localhost:${port}`;
    for (const id of ids.slice(0, 3)) {
      const response = await fetch(`${origin}/reports/${id}/preview`, { signal: AbortSignal.timeout(120000) });
      check(response.status === 200 && response.headers.get("content-type") === "image/png", "Image failed");
      const png = Buffer.from(await response.arrayBuffer());
      check(png.readUInt32BE(16) === 1200 && png.readUInt32BE(20) === 630, "Incorrect PNG dimensions");
      check(response.headers.get("cache-control")?.includes("s-maxage"), "Missing image cache policy");
    }
    for (const [id, status] of [["invalid", 404], [randomUUID(), 404], [ids[3], 503]]) {
      const response = await fetch(`${origin}/reports/${id}/preview`, { signal: AbortSignal.timeout(120000) });
      check(response.status === status && response.headers.get("cache-control") === "no-store", "Failure was cached or misclassified");
    }
    const page = await fetch(`${origin}/reports/${ids[0]}`, {
      headers: { "user-agent": "Twitterbot/1.0", host: `localhost:${port}` }, signal: AbortSignal.timeout(120000),
    });
    const html = await page.text();
    check(page.ok && html.includes(`${origin}/reports/${ids[0]}/preview`) &&
      html.includes('property="og:image"') && html.includes('name="twitter:card" content="summary_large_image"') &&
      html.includes('property="og:image:width" content="1200"') && html.includes('noindex') &&
      !html.includes("private-person@example.com"), "Rendered metadata mismatch");
    console.log("Passed: PNG dimensions, zero/large values, cache policy, missing/outage responses and rendered social metadata.");
  } finally {
    server?.kill();
    await Promise.race([new Promise((resolve) => !server || server.exitCode !== null || server.signalCode !== null
      ? resolve() : server.once("close", resolve)), sleep(5000)]);
    if (path.dirname(workspace) === root && path.basename(workspace).startsWith("og-fixture-")) {
      await unlink(path.join(workspace, "node_modules")).catch(() => {});
      await rm(workspace, { recursive: true, force: true, maxRetries: 10, retryDelay: 250 });
    }
  }
}

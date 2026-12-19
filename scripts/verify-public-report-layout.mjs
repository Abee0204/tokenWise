import { fork, spawn } from "node:child_process";
import { cp, mkdir, mkdtemp, rm, symlink, unlink, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import path from "node:path";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const check = (value, message) => { if (!value) throw new Error(message); };

if (process.argv.includes("--fixture-server")) {
  const http = createServer();
  await new Promise((resolve) => http.listen(0, "localhost", resolve));
  const port = http.address().port;
  const { default: next } = await import("next");
  const app = next({ dev: true, dir: process.env.TW_FIXTURE_DIR, hostname: "localhost", port });
  await app.prepare();
  const handle = app.getRequestHandler();
  http.on("request", (req, res) => void handle(req, res));
  process.send?.({ port });
} else {
  const root = path.resolve(".next");
  const workspace = path.join(root, `report-layout-fixture-${randomUUID()}`);
  await mkdir(workspace, { recursive: true });
  const browsers = [];
  let server;
  try {
    const { createServer: createVite } = await import("vite");
    const vite = await createVite({ configFile: false, server: { middlewareMode: true }, appType: "custom" });
    let report;
    try {
      const { optimizeWorkloads } = await vite.ssrLoadModule("/src/lib/tokenwise/engine/index.ts");
      const { makePublicSnapshot } = await vite.ssrLoadModule("/src/lib/tokenwise/reports/snapshot.ts");
      const result = optimizeWorkloads([{
        id: "Confidential Person private@example.com", providerId: "openai", modelId: "openai:gpt-6.3-astra",
        monthlyRequests: 10000, averageInputTokens: 1000, averageOutputTokens: 500,
        taskType: "Chat", qualityRequirement: "Cheapest that works", repeatedPrefixPercent: 0, batchEligiblePercent: 0,
      }]);
      report = { id: "123e4567-e89b-42d3-a456-426614174000", createdAt: "2024-03-01T12:00:00Z",
        snapshot: makePublicSnapshot(result) };
    } finally { await vite.close(); }
    for (const file of ["src", "public", "package.json", "tsconfig.json", "next.config.ts", "next-env.d.ts"]) {
      await cp(path.resolve(file), path.join(workspace, file), { recursive: true });
    }
    await symlink(path.resolve("node_modules"), path.join(workspace, "node_modules"), "junction");
    await writeFile(path.join(workspace, "src/app/reports/[id]/page.tsx"), `
      import { PublicReportView } from "@/components/reports/public-report-view";
      import { publicReportSchema } from "@/lib/tokenwise/reports/snapshot";
      import { publicReportMetadata } from "@/lib/tokenwise/reports/metadata";
      export const metadata = publicReportMetadata;
      export const dynamic = "force-dynamic";
      export default function Fixture() {
        return <PublicReportView report={publicReportSchema.parse(${JSON.stringify(report)})} />;
      }
    `);
    server = fork(new URL(import.meta.url), ["--fixture-server"], {
      env: { ...process.env, TW_FIXTURE_DIR: workspace, NEXT_TELEMETRY_DISABLED: "1",
        GEMINI_INTAKE_ENABLED: "false", RESEND_ENABLED: "false", SUPABASE_URL: "", SUPABASE_SECRET_KEY: "",
        SUPABASE_SERVICE_ROLE_KEY: "", GEMINI_API_KEY: "", RESEND_API_KEY: "" },
      windowsHide: true, stdio: ["ignore", "ignore", "pipe", "ipc"],
    });
    server.stderr.resume();
    const { port } = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Fixture server startup timed out")), 120000);
      server.once("message", (message) => { clearTimeout(timer); resolve(message); });
      server.once("exit", () => { clearTimeout(timer); reject(new Error("Fixture server exited")); });
    });
    const origin = `http://localhost:${port}`;
    async function browser() {
      const profile = await mkdtemp(path.join(root, "report-layout-browser-"));
      const chrome = process.env.CHROME_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
      const child = spawn(chrome, ["--headless=new", "--disable-gpu", "--no-first-run", "--disable-background-networking",
        "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank"],
      { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
      const instance = { child, profile, socket: null };
      browsers.push(instance);
      const endpoint = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("Chrome startup timed out")), 20000);
        child.once("error", reject);
        child.once("exit", () => reject(new Error("Chrome exited")));
        child.stderr.on("data", (chunk) => {
          const match = String(chunk).match(/DevTools listening on (ws:\/\/[^\s]+)/);
          if (match) { clearTimeout(timer); resolve(match[1]); }
        });
      });
      const pages = await (await fetch(`http://${new URL(endpoint).host}/json/list`)).json();
      const socket = new WebSocket(pages.find((p) => p.type === "page").webSocketDebuggerUrl);
      instance.socket = socket;
      await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
      let id = 0;
      const pending = new Map();
      socket.onmessage = ({ data }) => {
        const msg = JSON.parse(data);
        const waiter = pending.get(msg.id);
        if (!waiter) return;
        pending.delete(msg.id); clearTimeout(waiter.timer);
        if (msg.error) waiter.reject(new Error("Chrome command failed"));
        else waiter.resolve(msg.result);
      };
      function command(method, params = {}) {
        return new Promise((resolve, reject) => {
          const key = ++id;
          const timer = setTimeout(() => { pending.delete(key); reject(new Error(`Chrome timeout: ${method}`)); }, 120000);
          pending.set(key, { resolve, reject, timer });
          socket.send(JSON.stringify({ id: key, method, params }));
        });
      }
      async function evaluate(expression) {
        const result = await command("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true });
        if (result.exceptionDetails) throw new Error("Browser evaluation failed");
        return result.result.value;
      }
      await command("Page.enable");
      return { command, evaluate };
    }
    const first = await browser();
    await first.command("Page.navigate", { url: origin + "/reports/" + report.id });
    async function waitFor(tab) {
      for (let i = 0; i < 180; i++) {
        if (await tab.evaluate("!!document.querySelector('.shared-report-page h1')")) return;
        await sleep(500);
      }
      throw new Error("Report page did not render");
    }
    await waitFor(first);
    for (const width of [1440, 768, 390, 375]) {
      await first.command("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
      const state = await first.evaluate(`({ width: document.documentElement.clientWidth,
        scroll: document.documentElement.scrollWidth, headings: document.querySelectorAll('h1').length,
        privateText: document.body.innerText.includes('private@example.com'),
        controls: document.querySelectorAll('.shared-actions button').length })`);
      check(state.width === state.scroll && state.headings === 1 && !state.privateText && state.controls === 2,
        `Layout or privacy failure at ${width}px`);
    }
    await first.command("Browser.grantPermissions", { origin, permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"] });
    await first.command("Page.bringToFront");
    await sleep(1500);
    await first.evaluate("document.querySelector('.shared-actions button').click()");
    for (let i = 0; i < 30 && !(await first.evaluate("document.body.innerText.includes('Report link copied.')")); i++) await sleep(200);
    const link = await first.evaluate("navigator.clipboard.readText()");
    check(link === origin + "/reports/" + report.id, "Clipboard did not contain report link");
    const second = await browser();
    await second.command("Page.navigate", { url: link });
    await waitFor(second);
    check(await second.evaluate("localStorage.length === 0"), "Second session has existing storage");
    await first.command("Emulation.setEmulatedMedia", { media: "print" });
    check(await first.evaluate("getComputedStyle(document.querySelector('.shared-actions')).display === 'none'"), "Print controls visible");
    const pdf = await first.command("Page.printToPDF", { printBackground: true });
    check(pdf.data.length > 1000, "Print PDF was empty");
    console.log("Passed: 1440, 768, 390 and 375px layouts; clipboard; isolated session; print PDF; privacy and headings.");
  } finally {
    server?.kill();
    for (const { child, profile, socket } of browsers) {
      socket?.close(); child.kill();
      await Promise.race([new Promise((resolve) => child.exitCode !== null || child.signalCode !== null
        ? resolve() : child.once("close", resolve)), sleep(5000)]);
      if (path.dirname(profile) === root && path.basename(profile).startsWith("report-layout-browser-")) {
        await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 250 });
      }
    }
    await Promise.race([new Promise((resolve) => !server || server.exitCode !== null || server.signalCode !== null
      ? resolve() : server.once("close", resolve)), sleep(5000)]);
    if (path.dirname(workspace) === root && path.basename(workspace).startsWith("report-layout-fixture-")) {
      await unlink(path.join(workspace, "node_modules")).catch(() => {});
      await rm(workspace, { recursive: true, force: true, maxRetries: 10, retryDelay: 250 });
    }
  }
}

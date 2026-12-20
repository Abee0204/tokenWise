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
        monthlyRequests: 5000, averageInputTokens: 1000, averageOutputTokens: 500,
        taskType: "Chat", qualityRequirement: "Cheapest that works", repeatedPrefixPercent: 0, batchEligiblePercent: 0,
      }, {
        id: "second-private-workload", providerId: "openai", modelId: "openai:gpt-6.3-astra",
        monthlyRequests: 5000, averageInputTokens: 1000, averageOutputTokens: 500,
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
      await command("Page.addScriptToEvaluateOnNewDocument", { source: `
        const originalFetch = window.fetch.bind(window);
        const explicit = value => ({ value, source: "explicit", explanation: null });
        const extracted = {
          providerId: explicit("openai"), modelId: explicit("openai:gpt-6.3-astra"),
          monthlyRequests: explicit(5000), averageInputTokens: explicit(1000), averageOutputTokens: explicit(500),
          taskType: { value: "Chat", source: "inferred", explanation: "Synthetic chat workload." },
          qualityRequirement: explicit("Cheapest that works"), repeatedPrefixPercent: explicit(0), batchEligiblePercent: explicit(0)
        };
        window.__qaRequests = [];
        window.fetch = async (input, init) => {
          const url = String(input);
          if (!["/api/intake", "/api/leads", "/api/reports"].includes(url)) return originalFetch(input, init);
          const body = JSON.parse(init.body);
          window.__qaRequests.push({ url, body });
          await new Promise(resolve => setTimeout(resolve, 750));
          if (window.__qaFailure === url) return Response.json({ ok: false, error: { code: "NOT_CONFIGURED" } }, { status: 503 });
          if (url === "/api/intake") return Response.json({ ok: true, data: { workloads: [extracted], assumptions: [], warnings: [] } });
          if (url === "/api/leads") return Response.json({ ok: true, status: "saved", emailStatus: "accepted" });
          return Response.json({ id: "${report.id}", url: "/reports/${report.id}" }, { status: 201 });
        };
      ` });
      return { command, evaluate };
    }
    const first = await browser();
    async function waitFor(tab, expression) {
      for (let i = 0; i < 120; i++) {
        if (await tab.evaluate(expression)) return;
        await sleep(500);
      }
      const diagnostic = await tab.evaluate("({ share:document.querySelector('.share-report')?.innerText, errors:Array.from(document.querySelectorAll('.submit-error,.field-error,.lead-error')).map(e=>e.textContent) })");
      console.error("Synthetic browser diagnostics:", JSON.stringify(diagnostic));
      throw new Error("Browser condition timed out: " + expression);
    }
    async function layouts(tab) {
      for (const width of [1440, 1024, 768, 390, 375]) {
        await tab.command("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
        const state = await tab.evaluate("({ width: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth, headings: document.querySelectorAll('h1').length })");
        check(state.width === state.scroll && state.headings === 1, `Layout or heading failure at ${width}px`);
      }
    }
    await first.command("Page.navigate", { url: origin });
    await waitFor(first, "!!document.querySelector('#faq details summary')");
    await layouts(first);
    await first.evaluate("document.querySelector('#faq details summary').focus()");
    check(await first.evaluate("document.activeElement === document.querySelector('#faq details summary')"), "FAQ focus failed");
    await first.command("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", text: "\r", unmodifiedText: "\r", windowsVirtualKeyCode: 13 });
    await first.command("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
    await waitFor(first, "document.querySelectorAll('#faq details[open]').length === 1");
    await first.evaluate("document.querySelectorAll('#faq details summary')[1].click()");
    check(await first.evaluate("document.querySelectorAll('#faq details[open]').length === 1"), "FAQ opened multiple items");
    await first.evaluate("document.querySelectorAll('#faq details summary')[1].click()");
    check(await first.evaluate("document.querySelectorAll('#faq details[open]').length === 0"), "FAQ did not close");
    await first.evaluate("document.querySelector('.header-cta').click()");
    await waitFor(first, "!!document.querySelector('#calculator-workloads button[type=submit]:not(:disabled)')");
    const setFields = `(values => {
      for (const [name,value] of Object.entries(values)) {
        const el = document.querySelector('[name="workloads.0.' + name + '"]');
        const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
        el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', {bubbles:true}));
        el.dispatchEvent(new Event('change', {bubbles:true}));
      }
    })`;
    await first.evaluate(`(${setFields})({ modelId:"openai:gpt-6.3-astra", qualityRequirement:"Cheapest that works",
      taskType:"Chat", monthlyRequests:"5000", averageInputTokens:"1000", averageOutputTokens:"500" })`);
    await waitFor(first, "localStorage.getItem('tokenwise:calculator-draft')?.includes('5000')");
    await first.command("Page.reload");
    await waitFor(first, "document.querySelector('[name=\"workloads.0.monthlyRequests\"]')?.value === '5000'");
    await first.evaluate("document.querySelector('#calculator-workloads').requestSubmit()");
    await waitFor(first, "!!document.querySelector('.financial-overview')");
    await first.evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Describe with AI').click()");
    await waitFor(first, "!!document.querySelector('#intake-description')");
    await first.evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Use example').click()");
    await first.evaluate("window.__qaFailure='/api/intake'; Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Extract workloads').click()");
    await waitFor(first, "document.body.innerText.includes('Gemini is not configured')");
    check(await first.evaluate("window.__qaRequests.filter(r=>r.url==='/api/intake').length === 1"), "Extraction retried");
    await first.evaluate("window.__qaFailure=null");
    await first.evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Extract workloads').click()");
    await waitFor(first, "document.body.innerText.includes('Extracting workloads with Gemini')");
    await waitFor(first, "!!document.querySelector('.intake-review-item')");
    check(await first.evaluate("document.body.innerText.includes('Synthetic chat workload.')"), "Inference metadata missing");
    check(await first.evaluate("!localStorage.getItem('tokenwise:calculator-draft')?.includes('Our OpenAI GPT-6.3 Astra chatbot')"),
      "Raw intake description was persisted");
    await first.evaluate(`(() => {
      const el = document.querySelector('.intake-review-item input[type=number]');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'6000');
      el.dispatchEvent(new Event('input',{bubbles:true})); el.dispatchEvent(new Event('change',{bubbles:true}));
    })()`);
    await waitFor(first, "document.body.innerText.includes('Edited')");
    await first.evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Import reviewed workloads').click()");
    await waitFor(first, "!document.querySelector('.share-report') && !!document.querySelector('.results-stale-notice')");
    check(await first.evaluate("document.querySelectorAll('.workload-card').length === 2"), "Append lost manual workload");
    // The edited extracted workload is restored to the fixture's 5,000 requests.
    await first.evaluate(`(() => {
      const el = document.querySelector('[name="workloads.1.monthlyRequests"]');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'5000');
      el.dispatchEvent(new Event('input',{bubbles:true})); el.dispatchEvent(new Event('change',{bubbles:true}));
      document.querySelector('#calculator-workloads').requestSubmit();
    })()`);
    await waitFor(first, "!!document.querySelector('.share-report button') && !document.querySelector('.results-stale-notice')");
    await layouts(first);
    const figures = await first.evaluate("Array.from(document.querySelectorAll('.financial-overview dd')).slice(0,4).map(e=>e.textContent)");
    check(await first.evaluate("document.querySelector('[name=publishReport]')?.checked === false"), "Publication consent was preselected");
    check(await first.evaluate("document.querySelector('[name=publishReport]')?.getAttribute('aria-describedby') === 'lead-publication-help'"), "Publication disclosure missing");
    await first.evaluate("document.querySelector('.lead-form').requestSubmit()");
    await waitFor(first, "!!document.querySelector('#lead-email-error')");
    check(await first.evaluate("window.__qaRequests.filter(r=>r.url==='/api/leads').length === 0"), "Lead sent without consent");
    await first.evaluate(`(() => {
      const set = (el, value) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,value);
        el.dispatchEvent(new Event('input',{bubbles:true})); el.dispatchEvent(new Event('change',{bubbles:true})); };
      set(document.querySelector('.lead-form input[type=email]'),'qa@example.com');
      document.querySelector('.lead-form input[type=checkbox]').click();
      document.querySelector('[name=publishReport]').click();
    })()`);
    await first.evaluate("window.__qaFailure='/api/leads'; document.querySelector('.lead-form').requestSubmit()");
    await waitFor(first, "document.body.innerText.includes('Your request could not be saved')");
    await first.evaluate("window.__qaFailure=null");
    await first.evaluate("document.querySelector('.lead-form').requestSubmit()");
    await waitFor(first, "!!document.querySelector('.lead-feedback')");
    check(await first.evaluate("document.body.innerText.includes('accepted for sending')"), "Email status misleading");
    check(await first.evaluate("window.__qaRequests.filter(r=>r.url==='/api/leads').every(r=>r.body.publishReport === true)"), "Publication consent was not sent");
    await first.evaluate("document.querySelector('.share-report button').click()");
    await waitFor(first, "document.querySelector('.share-report button')?.textContent === 'Publish report'");
    await first.evaluate("document.querySelector('.share-report button').click()");
    await waitFor(first, "!!document.querySelector('.share-link input')");
    check(await first.evaluate("window.__qaRequests.filter(r=>r.url==='/api/reports').length === 1"), "Duplicate publication");
    await first.command("Browser.grantPermissions", { origin, permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"] });
    await first.command("Page.bringToFront");
    await sleep(1500);
    await first.evaluate("document.querySelector('.share-link button').click()");
    await waitFor(first, "document.body.innerText.includes('Report link copied.')");
    const link = await first.evaluate("navigator.clipboard.readText()");
    check(link === origin + "/reports/" + report.id, "Clipboard did not contain report link");
    const second = await browser();
    await second.command("Page.navigate", { url: link });
    await waitFor(second, "!!document.querySelector('.shared-report-page h1')");
    check(await second.evaluate("localStorage.length === 0"), "Second session has existing storage");
    const publicFigures = await second.evaluate("Array.from(document.querySelectorAll('.shared-figures dd')).slice(0,4).map(e=>e.textContent)");
    check(JSON.stringify(publicFigures) === JSON.stringify([figures[0], figures[1], figures[3], figures[2]]), "Financial figures differ");
    check(!(await second.evaluate("document.body.innerText.includes('private@example.com')")), "Private data exposed");
    await layouts(second);
    await second.command("Emulation.setEmulatedMedia", { media: "print" });
    check(await second.evaluate("getComputedStyle(document.querySelector('.shared-actions')).display === 'none'"), "Print controls visible");
    const pdf = await second.command("Page.printToPDF", { printBackground: true });
    check(pdf.data.length > 1000, "Print PDF was empty");
    await first.evaluate(`(() => {
      const el = document.querySelector('[name="workloads.0.monthlyRequests"]');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'7000');
      el.dispatchEvent(new Event('input',{bubbles:true})); el.dispatchEvent(new Event('change',{bubbles:true}));
    })()`);
    await waitFor(first, "!document.querySelector('.share-report') && !!document.querySelector('.results-stale-notice')");
    async function setRequests(value) {
      await first.evaluate(`(() => {
        for (const el of document.querySelectorAll('[name$=".monthlyRequests"]')) {
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el, ${JSON.stringify(value)});
          el.dispatchEvent(new Event('input',{bubbles:true})); el.dispatchEvent(new Event('change',{bubbles:true}));
        }
        document.querySelector('#calculator-workloads').requestSubmit();
      })()`);
    }
    async function submitInterest() {
      await first.evaluate(`(() => {
        const el = document.querySelector('.lead-form input[type=email]');
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'qa@example.com');
        el.dispatchEvent(new Event('input',{bubbles:true})); el.dispatchEvent(new Event('change',{bubbles:true}));
        document.querySelector('.lead-form input[type=checkbox]').click();
        document.querySelector('.lead-form').requestSubmit();
      })()`);
    }
    await setRequests("100000");
    await waitFor(first, "document.body.innerText.includes('Discuss your estimate with Meterline.')");
    await submitInterest();
    await waitFor(first, "document.body.innerText.includes('No meeting has been booked.')");
    await setRequests("1");
    await waitFor(first, "document.body.innerText.includes('limited room for further savings')");
    await submitInterest();
    await waitFor(first, "document.body.innerText.includes('Automated price monitoring and notifications are not available yet.')");
    console.log("Passed: navigation, keyboard FAQ, manual and mocked AI review, persistence, calculation, consent, mocked email, publication, clipboard, separate session, printing, stale links and five viewport widths.");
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

import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import path from "node:path";

// Run against a local Next dev server. Publication is intercepted in-page.
const chrome = process.env.CHROME_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const root = path.resolve(".next");
const profile = await mkdtemp(path.join(root, "report-layout-"));
const browser = spawn(chrome, ["--headless=new", "--disable-gpu", "--no-first-run",
  "--no-default-browser-check", "--disable-background-networking", "--remote-debugging-port=0",
  `--user-data-dir=${profile}`, "about:blank"], { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
let socket;
try {
  const endpoint = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Chrome startup timed out")), 15000);
    browser.on("error", reject);
    browser.on("exit", () => reject(new Error("Chrome exited early")));
    browser.stderr.on("data", (chunk) => {
      const match = String(chunk).match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (match) { clearTimeout(timer); resolve(match[1]); }
    });
  });
  const host = new URL(endpoint).host;
  const pages = await (await fetch(`http://${host}/json/list`)).json();
  const page = pages.find((p) => p.type === "page");
  if (!page) throw new Error("No browser page");
  socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let sequence = 0;
  const pending = new Map();
  socket.onmessage = ({ data }) => {
    const response = JSON.parse(data);
    if (!response.id) return;
    const waiter = pending.get(response.id);
    pending.delete(response.id);
    if (response.error) waiter.reject(new Error("Browser command failed"));
    else waiter.resolve(response.result);
  };
  function command(method, params = {}) {
    const id = ++sequence;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }
  async function evaluate(expression) {
    const response = await command("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (response.exceptionDetails) throw new Error("Page evaluation failed");
    return response.result.value;
  }
  async function waitFor(expression) {
    for (let i = 0; i < 120; i++) {
      if (await evaluate(expression)) return;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    const errors = await evaluate("Array.from(document.querySelectorAll('.field-error,.form-root-error,.submit-error')).map(e=>e.textContent)");
    throw new Error("Page condition timed out: " + JSON.stringify(errors));
  }
  await command("Page.enable");
  await command("Page.addScriptToEvaluateOnNewDocument", { source: `
    const originalFetch = window.fetch.bind(window);
    window.fetch = (input, init) => {
      if (String(input).includes('/api/reports')) {
        window.__reportRequests = (window.__reportRequests || 0) + 1;
        const id = '123e4567-e89b-42d3-a456-426614174000';
        return Promise.resolve(new Response(JSON.stringify({id,url:'/reports/' + id}),
          {status:201,headers:{'Content-Type':'application/json'}}));
      }
      if (String(input).includes('/api/leads')) throw new Error('Lead requests blocked');
      return originalFetch(input, init);
    };
  ` });
  await command("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await command("Page.navigate", { url: "http://localhost:3000/calculator" });
  await waitFor("!!document.querySelector('input[name=\"workloads.0.monthlyRequests\"]')");
  await waitFor("!!document.querySelector('#calculator-workloads button[type=submit]:not(:disabled)')");
  await evaluate(`(async () => {
    const set = (name, value) => {
      const el = document.querySelector('[name="workloads.0.' + name + '"]');
      const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
      el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', {bubbles:true}));
      el.dispatchEvent(new Event('change', {bubbles:true}));
    };
    set('providerId', 'openai'); await new Promise(r=>setTimeout(r,100));
    set('modelId', 'openai:gpt-6.3-astra'); set('taskType','Chat');
    set('qualityRequirement','Cheapest that works'); set('monthlyRequests','10000');
    set('averageInputTokens','1000'); set('averageOutputTokens','500');
    document.querySelector('#calculator-workloads').requestSubmit();
  })()`);
  await waitFor("!!document.querySelector('.share-report button')");
  const layout = "({width:document.documentElement.clientWidth,scrollWidth:document.documentElement.scrollWidth,form:!!document.querySelector('.share-report')})";
  const desktop = await evaluate(layout);
  await evaluate("document.querySelector('.share-report button').click()");
  await waitFor("document.body.innerText.includes('Anyone with the link can view them')");
  if (await evaluate("window.__reportRequests || 0")) throw new Error("Published before confirmation");
  await evaluate("document.querySelector('.share-report button').click()");
  await waitFor("!!document.querySelector('.share-link input')");
  if (await evaluate("window.__reportRequests") !== 1) throw new Error("Unexpected publication count");
  await command("Emulation.setDeviceMetricsOverride", { width: 375, height: 812, deviceScaleFactor: 1, mobile: false });
  const mobile = await evaluate(layout);
  await evaluate(`(() => {
    const input = document.querySelector('[name="workloads.0.monthlyRequests"]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'20000');
    input.dispatchEvent(new Event('input',{bubbles:true}));
    input.dispatchEvent(new Event('change',{bubbles:true}));
  })()`);
  await waitFor("!document.querySelector('.share-report') && !!document.querySelector('.results-stale-notice')");
  if (!desktop.form || !mobile.form || desktop.scrollWidth > desktop.width || mobile.scrollWidth > mobile.width) {
    throw new Error("Unexpected layout overflow or missing form");
  }
  console.log(JSON.stringify({ desktop, mobile, mockedPublication: true, staleLinkHidden: true }));
} finally {
  socket?.close();
  browser.kill();
  await new Promise((resolve) => browser.exitCode !== null ? resolve() : browser.once("exit", resolve));
  if (path.dirname(profile) === root && path.basename(profile).startsWith("report-layout-")) {
    await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 250 });
  }
}

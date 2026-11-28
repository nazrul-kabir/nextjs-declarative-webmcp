// Acts as the "agent": drives declarative WebMCP tools over CDP (Chrome 153, headless).
import puppeteer from "puppeteer-core";
import fs from "node:fs";
import os from "node:os";

// --browser edge|chrome (default: edge on Windows, chrome elsewhere). Override the binary with CHROME_PATH.
const which = (process.argv.find((a, i, all) => all[i - 1] === "--browser") ?? (os.platform() === "win32" ? "edge" : "chrome")).toLowerCase();
const CANDIDATES = {
  win32: {
    chrome: [process.env.PROGRAMFILES + "\\Google\\Chrome\\Application\\chrome.exe",
             process.env["PROGRAMFILES(X86)"] + "\\Google\\Chrome\\Application\\chrome.exe",
             process.env.LOCALAPPDATA + "\\Google\\Chrome\\Application\\chrome.exe"],
    edge:   [process.env["PROGRAMFILES(X86)"] + "\\Microsoft\\Edge\\Application\\msedge.exe",
             process.env.PROGRAMFILES + "\\Microsoft\\Edge\\Application\\msedge.exe"],
  },
  darwin: {
    chrome: ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"],
    edge:   ["/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"],
  },
  linux: {
    chrome: ["/usr/bin/google-chrome", "/usr/bin/google-chrome-stable"],
    edge:   ["/usr/bin/microsoft-edge", "/usr/bin/microsoft-edge-stable"],
  },
};
const executablePath = process.env.CHROME_PATH
  ?? (CANDIDATES[os.platform()]?.[which] ?? []).find((p) => p && fs.existsSync(p));
if (!executablePath) {
  console.error(`Could not find ${which}. Set CHROME_PATH to the browser's .exe path.`);
  process.exit(1);
}

const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const out = { env: {}, checks: {} };
const log = (...a) => console.log(...a);

function nextWeekday(dow /* 1=Mon */) {
  const d = new Date();
  do d.setDate(d.getDate() + 1); while (d.getDay() !== dow);
  return d.toISOString().slice(0, 10);
}
function nextSaturday() { return nextWeekday(6); }
const TUE = nextWeekday(2), WED = nextWeekday(3);
const stats = async () => (await fetch(BASE + "/api/stats")).json();

const browser = await puppeteer.launch({
  executablePath, headless: true,
  // edge://flags / chrome://flags live in the user's own profile; Puppeteer starts a fresh one,
  // so WebMCP has to be switched on here. Harmless where it's already on.
  args: [...(os.platform() === "linux" ? ["--no-sandbox"] : []), "--enable-features=WebMCP",
         ...(process.env.EXTRA_ARGS ?? "").split(" ").filter(Boolean)],
});
out.env.browser = which;
out.env.executablePath = executablePath;
out.env.version = await browser.version();

async function agentPage(url, { js = true } = {}) {
  const page = await browser.newPage();
  await page.setJavaScriptEnabled(js);
  const consoleMsgs = [];
  page.on("console", (m) => consoleMsgs.push(`${m.type()}: ${m.text()}`));
  const cdp = await page.createCDPSession();
  const tools = new Map();
  const waiters = new Map();
  cdp.on("WebMCP.toolsAdded", (e) => e.tools.forEach((t) => tools.set(t.name, t)));
  cdp.on("WebMCP.toolsRemoved", (e) => e.tools.forEach((t) => tools.delete(t.name)));
  const early = new Map();
  cdp.on("WebMCP.toolResponded", (e) => { const w = waiters.get(e.invocationId); w ? w(e) : early.set(e.invocationId, e); });
  await cdp.send("WebMCP.enable");
  await page.goto(url, { waitUntil: js ? "networkidle0" : "load" });
  await new Promise((r) => setTimeout(r, 300));

  async function invoke(name, input) {
    const t = tools.get(name);
    if (!t) throw new Error(`tool ${name} not registered`);
    const { invocationId } = await cdp.send("WebMCP.invokeTool", { frameId: t.frameId, toolName: name, input });
    const responded = early.has(invocationId) ? Promise.resolve(early.get(invocationId)) : new Promise((res) => waiters.set(invocationId, res));
    return { invocationId, responded };
  }
  const settle = (p, ms = 6000) =>
    Promise.race([p, new Promise((r) => setTimeout(() => r({ status: "NO_RESPONSE_WITHIN_" + ms + "ms" }), ms))]);
  return { page, cdp, tools, invoke, settle, consoleMsgs };
}

// ---------- Derived schemas ----------
{
  const a = await agentPage(BASE + "/");
  out.schemas = Object.fromEntries([...a.tools].map(([n, t]) => [n, { description: t.description, inputSchema: t.inputSchema }]));
  out.rawToolKeys = Object.keys([...a.tools.values()][0] ?? {});
  await a.page.close();
}

// ---------- Check 1: toolautosubmit pass-through ----------
{
  const html = await (await fetch(BASE + "/lab")).text();
  const a = await agentPage(BASE + "/lab");
  const dom = await a.page.evaluate(() => ({
    bool: document.querySelector("#bool").hasAttribute("toolautosubmit"),
    empty: document.querySelector("#empty").hasAttribute("toolautosubmit"),
  }));
  out.checks.c1_toolautosubmit = {
    ssr: {
      bool: /id="bool"[^>]*\stoolautosubmit=/.test(html),
      empty: /id="empty"[^>]*\stoolautosubmit=/.test(html),
    },
    hydratedDom: dom,
    reactWarnings: a.consoleMsgs.filter((m) => /toolautosubmit|non-boolean/i.test(m)),
  };
  await a.page.close();
}

// ---------- Check 1b: toolautosubmit="false" (presence-based attribute) ----------
{
  const a = await agentPage(BASE + "/lab");
  await a.page.evaluate(() => {
    const mk = (id, attr) => `<form id="${id}" toolname="${id}" tooldescription="Books an appointment" ${attr}><input name="q"><button>Confirm</button></form>`;
    document.body.insertAdjacentHTML("beforeend", mk("probe_false", 'toolautosubmit="false"') + mk("probe_absent", ""));
    window.__subs = [];
    for (const id of ["probe_false", "probe_absent"]) document.getElementById(id).addEventListener("submit", (e) => {
      window.__subs.push({ form: id, agentInvoked: e.agentInvoked });
      e.preventDefault();
      if (typeof e.respondWith === "function") e.respondWith(Promise.resolve({ booked: true, form: id }));
    });
  });
  await new Promise((r) => setTimeout(r, 400));
  const res = {};
  for (const id of ["probe_false", "probe_absent"]) {
    const call = await a.invoke(id, { q: "Alex Virtanen" });
    const resp = await a.settle(call.responded, 2500);          // nobody clicks anything
    res[id] = {
      annotations: a.tools.get(id)?.annotations ?? null,
      submitsWithoutClick: await a.page.evaluate((n) => window.__subs.filter((x) => x.form === n), id),
      agentGot: resp,
    };
  }
  out.checks.c1b_toolautosubmit_false = res;
  await a.page.close();
}

// ---------- Check 3: controlled inputs + user-review flow ----------
{
  const a = await agentPage(BASE + "/");
  const input = { name: "Alex Virtanen", email: "alex@example.com", service: "follow-up", date: TUE, time: "09:30" };
  const before = await stats();
  const { responded } = await a.invoke("book_appointment", input);
  await new Promise((r) => setTimeout(r, 800));
  const afterFill = await a.page.evaluate(() => {
    const f = document.querySelector("#booking");
    const dom = Object.fromEntries([...new FormData(f)]);
    let formActive = null, submitActive = null;
    try { formActive = f.matches(":tool-form-active"); submitActive = f.querySelector("button[type=submit]").matches(":tool-submit-active"); } catch (e) { formActive = "unsupported: " + e.message; }
    return { dom, reactState: JSON.parse(document.querySelector('[data-testid="react-state"]').textContent), formActive, submitActive };
  });
  await a.page.click('[data-testid="rerender"]');
  await new Promise((r) => setTimeout(r, 300));
  const afterRerender = await a.page.evaluate(() => Object.fromEntries([...new FormData(document.querySelector("#booking"))]));
  const midStats = await stats();
  // The user reviews and clicks Confirm.
  await a.page.click("#booking button[type=submit]");
  const resp = await a.settle(responded);
  await new Promise((r) => setTimeout(r, 500));
  const after = await stats();
  out.checks.c3_controlled_inputs = {
    input, afterFill, afterRerender,
    autoSubmittedBeforeUserClick: (midStats.calls.bookAppointment ?? 0) > (before.calls.bookAppointment ?? 0),
    agentGotAfterUserConfirm: resp,
    serverActionRuns: (after.calls.bookAppointment ?? 0) - (before.calls.bookAppointment ?? 0),
    uiResult: await a.page.$eval('[data-testid="booking-result"]', (e) => e.textContent),
  };
  await a.page.close();
}

// ---------- Check 4: respondWith + Server Action ----------
{
  const a = await agentPage(BASE + "/");
  const s0 = await stats();
  const ok = await a.settle((await a.invoke("check_availability", { service: "follow-up", date: WED })).responded);
  const s1 = await stats();
  const weekend = await a.settle((await a.invoke("check_availability", { service: "follow-up", date: nextSaturday() })).responded);
  await a.page.close();

  // Conflict: 10:00 is always booked -> errors + alternatives back to the agent.
  const b = await agentPage(BASE + "/");
  const conflictCall = await b.invoke("book_appointment", { name: "Test User", email: "t@example.com", service: "sports-massage", date: WED, time: "10:00" });
  await new Promise((r) => setTimeout(r, 500));
  await b.page.click("#booking button[type=submit]");
  const conflict = await b.settle(conflictCall.responded);
  await b.page.close();

  // Server Action only, no respondWith.
  const c = await agentPage(BASE + "/lab");
  const s2 = await stats();
  const actionOnly = await c.settle((await c.invoke("lab_action_only", { service: "follow-up", date: WED })).responded);
  await new Promise((r) => setTimeout(r, 800));
  const s3 = await stats();
  const actionOnlyUi = await c.page.$eval('[data-testid="action-only-result"]', (e) => e.textContent);
  await c.page.close();

  // Human path still uses the Server Action.
  const h = await browser.newPage();
  await h.goto(BASE + "/", { waitUntil: "networkidle0" });
  await h.select("#availability select[name=service]", "initial-assessment");
  await h.$eval("#availability input[name=date]", (el, v) => { el.value = v; }, WED);
  const s4 = await stats();
  await h.click("#availability button[type=submit]");
  await h.waitForSelector('[data-testid="availability-result"]:not([hidden])', { timeout: 5000 });
  const s5 = await stats();
  const humanUi = await h.$eval('[data-testid="availability-result"]', (e) => e.textContent);
  await h.close();

  out.checks.c4_respondWith_server_action = {
    agentOk: ok,
    serverActionRunsPerAgentCall: (s1.calls.checkAvailability ?? 0) - (s0.calls.checkAvailability ?? 0),
    agentWeekendError: weekend,
    agentBookingConflict: conflict,
    actionOnlyNoRespondWith: { agentGot: actionOnly, serverActionRan: (s3.calls.checkAvailability ?? 0) - (s2.calls.checkAvailability ?? 0), ui: actionOnlyUi },
    humanPath: { serverActionRan: (s5.calls.checkAvailability ?? 0) - (s4.calls.checkAvailability ?? 0), ui: JSON.parse(humanUi) },
  };
}

// ---------- Check 5: before hydration (JS disabled) ----------
{
  const a = await agentPage(BASE + "/", { js: false });
  const registered = [...a.tools.keys()];
  const s0 = await stats();
  let noJsCall = null;
  try {
    const call = await a.invoke("check_availability", { service: "follow-up", date: WED });
    noJsCall = await a.settle(call.responded, 5000);
  } catch (e) { noJsCall = { error: e.message }; }
  await new Promise((r) => setTimeout(r, 1000));
  const s1 = await stats();
  out.checks.c5_before_hydration = {
    toolsRegisteredWithJsDisabled: registered,
    agentCallWithoutJs: noJsCall,
    serverActionRan: (s1.calls.checkAvailability ?? 0) - (s0.calls.checkAvailability ?? 0),
    pageUrlAfter: a.page.url(),
  };
  await a.page.close();
}

// ---------- Events ----------
{
  const a = await agentPage(BASE + "/lab");
  const ev = await a.page.evaluate(() => ({
    documentModelContext: "modelContext" in document,
    navigatorModelContext: "modelContext" in navigator,
    agentInvokedInProto: "agentInvoked" in SubmitEvent.prototype,
  }));
  out.events = ev;
  await a.page.close();
}

await browser.close();
const file = `results-${which}.json`;
fs.writeFileSync(file, JSON.stringify(out, null, 2));
const c = out.checks;
const row = (name, ok, note) => console.log(`${ok ? "PASS" : "FAIL"}  ${name.padEnd(42)} ${note}`);
console.log(`\n${out.env.version}  (${executablePath})`);
console.log(`Tools found: ${Object.keys(out.schemas).join(", ") || "NONE (is WebMCP available in this browser?)"}\n`);
row("1 toolautosubmit={true} dropped by React", !c.c1_toolautosubmit.hydratedDom.bool && c.c1_toolautosubmit.hydratedDom.empty, "(expected: dropped; \"\" kept)");
row('1b toolautosubmit="false" still autosubmits', c.c1b_toolautosubmit_false.probe_false.submitsWithoutClick.length === 1 && c.c1b_toolautosubmit_false.probe_absent.submitsWithoutClick.length === 0, "(expected: \"false\" submits, absent waits)");
row("3 agent fill updates React state", c.c3_controlled_inputs.afterFill.reactState.name === "Alex Virtanen", "");
row("3 waits for user, then respondWith", !c.c3_controlled_inputs.autoSubmittedBeforeUserClick && c.c3_controlled_inputs.agentGotAfterUserConfirm.status === "Completed", "");
row("4a respondWith + Server Action", c.c4_respondWith_server_action.agentOk.status === "Completed" && c.c4_respondWith_server_action.serverActionRunsPerAgentCall === 1, "");
row("4b Server Action alone -> agent error", c.c4_respondWith_server_action.actionOnlyNoRespondWith.agentGot.status === "Error", "(expected: Error)");
row("5 tools registered with JS off", c.c5_before_hydration.toolsRegisteredWithJsDisabled.length === 2, "");
console.log(`\nFull details: ${file}`);

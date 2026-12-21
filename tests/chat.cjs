const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const root = path.resolve(__dirname, "..");
const shots = process.env.BATON_SCREENSHOTS;

function renderPage() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "baton-chat-"));
  const url = (...parts) => pathToFileURL(path.join(root, ...parts)).href;
  const html = fs
    .readFileSync(path.join(root, "media/chat.html"), "utf8")
    .replace("{{csp}}", "default-src 'none'; style-src file:; script-src file:")
    .replaceAll("{{nonce}}", "test")
    .replace("{{css}}", url("media/chat.css"))
    .replace("{{js}}", url("media/chat.js"))
    .replace("{{markdown}}", url("vendor/markdown.js"));
  const file = path.join(dir, "chat.html");
  fs.writeFileSync(file, html);
  return pathToFileURL(file).href;
}

const PROFILES = [
  { id: "default", label: "Default", isDefault: true, state: "signedOut" },
  { id: "work", label: "Work", isDefault: false, state: "signedIn", email: "me@company.example", orgName: "Company", plan: "max" },
  { id: "personal", label: "Personal", isDefault: false, state: "signedIn", email: "me@example.com", orgName: "Personal", plan: "pro" },
];
const SESSIONS = [
  { id: "s1", title: "Fix checkout", time: Date.now(), size: 2_000_000, ownerProfileId: "work", ownerLabel: "Work" },
  { id: "s2", title: "Plan the dashboard", time: Date.now() - 90_000_000, size: 300_000, ownerProfileId: "personal", ownerLabel: "Personal" },
];

(async () => {
  const page = renderPage();
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    for (const [width, theme] of [
      [1140, "dark"],
      [1140, "light"],
      [380, "dark"],
    ]) {
      const p = await browser.newPage({ viewport: { width, height: 760 } });
      p.setDefaultTimeout(3000);
      const errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
      await p.addInitScript((theme) => {
        window.events = [];
        window.acquireVsCodeApi = () => ({ postMessage: (m) => window.events.push(m) });
        document.addEventListener("DOMContentLoaded", () => document.body.classList.add(`vscode-${theme}`));
      }, theme);
      await p.goto(page);
      const push = (data) => p.evaluate((data) => window.dispatchEvent(new MessageEvent("message", { data })), data);
      const last = () => p.evaluate(() => window.events.at(-1));
      const shot = (name) => shots && p.screenshot({ path: path.join(shots, `${width}-${theme}-${name}.png`) });
      assert.equal((await last()).type, "ready");

      await push({ kind: "init", folder: "demo" });
      await push({ kind: "busy", busy: false });
      await push({ kind: "profiles", profiles: PROFILES, activeId: "work" });
      await push({ kind: "sessions", sessions: SESSIONS });
      assert.equal(await p.innerText("#whoLabel"), "Work");
      await shot("empty");

      await p.fill("#draft", "Test");
      await p.keyboard.press("Shift+Enter");
      await p.keyboard.type("next");
      await p.keyboard.press("Enter");
      const sent = await last();
      assert.deepEqual(
        { type: sent.type, text: sent.text, profileId: sent.profileId, mode: sent.mode, sessionId: sent.sessionId },
        { type: "send", text: "Test\nnext", profileId: "work", mode: "ask", sessionId: "" },
      );

      await push({ kind: "busy", busy: true });
      await push({ kind: "turnStart", prompt: "Test\nnext", profileLabel: "Work", switched: false });
      await push({ kind: "delta", block: "1:0", text: "**Hello**" });
      await p.waitForSelector(".markdown strong");
      await push({ kind: "delta", block: "1:0", text: " world" });
      await push({ kind: "tool", tool: { name: "Bash", id: "t", state: "Requested", input: { command: "printf ok" } } });
      await push({ kind: "permission", request: { name: "Bash", token: "1", input: { command: "printf ok" } } });
      await shot("permission");
      await p.click("#deny");
      assert.deepEqual(await last(), { type: "decision", token: "1", allow: false });
      await push({ kind: "dismiss", token: "1" });
      await push({
        kind: "permission",
        request: { name: "Edit", token: "2", input: { file_path: "a.ts", old_string: "old", new_string: "new" } },
      });
      await p.click("#allow");
      assert.deepEqual(await last(), { type: "decision", token: "2", allow: true });
      await push({ kind: "dismiss", token: "2" });
      await push({ kind: "tool", tool: { id: "t", state: "Completed", output: "ok" } });
      await p.click(".tool summary");
      await p.fill("#draft", "next prompt");
      await push({ kind: "turnEnd", sessionId: "s1", reply: "Hello world" });
      await push({ kind: "busy", busy: false });
      assert.equal(await p.inputValue("#draft"), "next prompt");
      assert.equal(await p.locator(".markdown").count(), 1);
      assert.match(await p.innerText(".markdown"), /Hello world/);
      assert.match(await p.innerText(".speaker"), /Work/);
      assert.equal(await p.evaluate(() => document.body.scrollWidth <= innerWidth), true);
      await shot("reply");

      await p.click("#who");
      await p.waitForSelector("#whoMenu:not([hidden])");
      await shot("menu");
      await p.click("#whoMenu button:has-text('Personal')");
      assert.deepEqual(await last(), { type: "selectProfile", profileId: "personal" });
      assert.equal(await p.innerText("#whoLabel"), "Personal");
      assert.equal(await p.isVisible("#handoff"), true);
      assert.match(await p.innerText("#handoffText"), /Started with Work.*as Personal/);

      await p.selectOption("#mode", "read");
      await p.focus("#draft");
      await p.keyboard.press("Meta+Enter");
      const second = await last();
      assert.equal(second.mode, "read");
      assert.equal(second.profileId, "personal");
      assert.equal(second.sessionId, "s1");
      await push({ kind: "busy", busy: true });
      await push({ kind: "turnStart", prompt: "next prompt", profileLabel: "Personal", switched: true });
      await p.keyboard.press("Escape");
      assert.equal((await last()).type, "stop");
      await push({
        kind: "error",
        message: "Claude AI usage limit reached.",
        limitReached: true,
        turnFailed: true,
      });
      await push({ kind: "busy", busy: false });
      assert.equal(await p.isVisible("#limit"), true);
      assert.equal(await p.inputValue("#draft"), "next prompt");
      await shot("limit");
      await p.click("#limitOptions button:has-text('Continue as Work')");
      assert.deepEqual(await last(), { type: "selectProfile", profileId: "work" });
      assert.equal(await p.isVisible("#limit"), false);

      if (width > 760) await p.click("#people");
      else {
        await p.click("#open");
        await p.click("#account");
      }
      await p.waitForSelector("#accounts[open]");
      assert.equal(await p.locator(".profile").count(), 3);
      await shot("accounts");
      await p.click(".profile:has-text('Default') button:has-text('Sign in')");
      assert.deepEqual(await last(), { type: "signIn", profileId: "default" });

      assert.deepEqual(errors, []);
      console.log(width, theme, "passed");
      await p.close();
    }
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

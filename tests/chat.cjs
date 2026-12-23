const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const path = require("node:path");
const { PROFILES, SESSIONS, renderPage } = require("./fixtures/page.cjs");

const shots = process.env.BATON_SCREENSHOTS;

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
        window.saved = { sessionId: "s2", profileId: "work", mode: "read", draft: "Saved draft" };
        window.acquireVsCodeApi = () => ({
          postMessage: (m) => m.type !== "focus" && window.events.push(m),
          getState: () => window.saved,
          setState: (s) => {
            window.saved = s;
          },
        });
        document.addEventListener("DOMContentLoaded", () => document.body.classList.add(`vscode-${theme}`));
      }, theme);
      await p.goto(page);
      const push = (data) => p.evaluate((data) => window.dispatchEvent(new MessageEvent("message", { data })), data);
      const last = () => p.evaluate(() => window.events.at(-1));
      const shot = (name) => shots && p.screenshot({ path: path.join(shots, `${width}-${theme}-${name}.png`) });
      assert.deepEqual(await last(), { type: "ready", sessionId: "s2", profileId: "work" });
      assert.equal(await p.inputValue("#draft"), "Saved draft");
      assert.equal(await p.inputValue("#mode"), "read");
      await p.selectOption("#mode", "ask");
      await p.fill("#draft", "");

      await push({ kind: "init", folder: "demo", root: "/demo", sessionId: "" });
      await push({ kind: "busy", busy: false });
      await push({ kind: "profiles", profiles: PROFILES, activeId: "work" });
      await push({ kind: "sessions", sessions: SESSIONS });
      assert.equal(await p.innerText("#whoLabel"), "Work");
      await shot("empty");

      await push({
        kind: "references",
        references: [
          { path: "src/a.ts", lines: [3, 9] },
          { path: "src", folder: true },
          { path: "b.md", lines: [1, 1], snippet: "```js\n```" },
        ],
      });
      assert.equal(
        await p.inputValue("#draft"),
        'Project file: "src/a.ts", lines 3-9\nProject folder: "src"\nProject file: "b.md", line 1, with unsaved changes:\n````\n```js\n```\n````\n',
      );
      await p.waitForFunction(() => window.saved.root === "/demo" && window.saved.draft.startsWith("Project file"));

      if (width === 380) {
        await p.setViewportSize({ width: 290, height: 760 });
        const box = async (id) => p.locator(id).boundingBox();
        const [frame, send, headline] = [await box(".box"), await box("#send"), await box("#headline")];
        assert.equal(send.width, 34);
        assert(send.x + send.width <= frame.x + frame.width - 8);
        assert(headline.width >= 110);
        assert.equal(await p.evaluate(() => document.body.scrollWidth <= innerWidth), true);
        await shot("sidebar");
        await p.setViewportSize({ width, height: 760 });
      }

      await p.click("#newTab");
      assert.deepEqual(await last(), { type: "openTab", sessionId: "" });
      if (width <= 760) await p.click("#open");
      await p.click(".thread:has-text('Fix checkout')", { modifiers: ["ControlOrMeta"] });
      assert.deepEqual(await last(), { type: "openTab", sessionId: "s1" });
      if (width <= 760) await p.mouse.click(width - 10, 300);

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
      assert.match(await p.innerText("#payload .del"), /old/);
      assert.match(await p.innerText("#payload .add"), /new/);
      await shot("permission-edit");
      await p.click("#allow");
      assert.deepEqual(await last(), { type: "decision", token: "2", allow: true });
      await push({ kind: "dismiss", token: "2" });
      await push({ kind: "tool", tool: { id: "t", state: "Completed", output: "ok" } });
      const diff = { added: 2, removed: 1, hunks: [{ start: 4, lines: [" x", "-old", "+new", "+more"] }] };
      await push({ kind: "thinking" });
      await push({ kind: "thinking" });
      await push({
        kind: "tool",
        tool: { id: "e", name: "Edit", state: "Requested", input: { file_path: "/demo/src/a.ts", old_string: "old", new_string: "new" } },
      });
      await push({ kind: "tool", tool: { id: "e", state: "Completed", output: "done", diff } });
      await push({ kind: "delta", block: "2:0", text: "Finished" });
      await p.fill("#draft", "next prompt");
      await push({ kind: "turnEnd", sessionId: "s1", reply: "Hello world" });
      await push({ kind: "busy", busy: false });
      assert.equal(await p.inputValue("#draft"), "next prompt");
      assert.equal(await p.locator(".turn").count(), 1);
      assert.equal(await p.locator(".speaker").count(), 1);
      assert.equal(await p.locator(".thinking").count(), 1);
      assert.equal(await p.locator(".markdown").count(), 2);
      assert.match(await p.innerText(".markdown >> nth=0"), /Hello world/);
      assert.match(await p.innerText(".speaker"), /Work/);
      assert.deepEqual(await p.locator(".tool .diff .num").allInnerTexts(), ["4", "5", "5", "6"]);
      assert.match(await p.innerText(".facts"), /2 steps · 1 file changed/);
      assert.match(await p.innerText(".facts .counts"), /\+2\s*−1/);
      await p.click(".summary .file");
      assert.deepEqual(await last(), { type: "openFile", path: "/demo/src/a.ts", line: undefined });
      await p.click(".tool .file");
      assert.deepEqual(await last(), { type: "openFile", path: "/demo/src/a.ts", line: 4 });
      await p.click("#steps");
      assert.equal(await p.locator(".step:visible").count(), 1);
      assert.match(await p.innerText(".reply:visible"), /Finished/);
      await p.waitForFunction(() => window.saved.view === "replies");
      await p.click("#steps");
      assert.equal(await p.locator(".step:visible").count(), 5);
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
      assert.equal(await p.isVisible("#handoff"), false);
      await push({ kind: "sessions", sessions: SESSIONS });
      assert.equal(await p.isVisible("#handoff"), false);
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
      assert.equal(await p.isVisible("#handoff"), true);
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

      await p.keyboard.press("Escape");
      await push({ kind: "init", folder: "demo", root: "/demo", sessionId: "s1" });
      const ran = (id) => ({ kind: "tool", tool: { id, name: "Bash", state: "Completed", input: { command: id }, output: id } });
      await push({
        kind: "history",
        sessionId: "s1",
        cursor: 9,
        earlier: false,
        items: [ran("b"), { kind: "text", text: "Second" }, { kind: "note", text: "Continued as Personal" }, { kind: "text", text: "Third" }],
      });
      assert.equal(await p.locator(".turn").count(), 2);
      await push({
        kind: "history",
        sessionId: "s1",
        cursor: 0,
        earlier: true,
        items: [{ kind: "user", text: "Question", time: Date.now() }, { kind: "text", text: "First" }, ran("a")],
      });
      assert.equal(await p.locator(".turn").count(), 2);
      assert.equal(await p.locator(".turn >> nth=0 >> .step").count(), 4);
      assert.match(await p.innerText(".facts >> nth=0"), /2 steps/);
      assert.equal(await p.isVisible("#older"), false);
      await shot("history");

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

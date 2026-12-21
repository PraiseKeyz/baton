const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const path = require("node:path");
const { CAPABILITIES, PROFILES, SESSIONS, renderPage } = require("./fixtures/page.cjs");

const shots = process.env.BATON_SCREENSHOTS;

(async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    for (const width of [900, 300]) {
      const p = await browser.newPage({ viewport: { width, height: 760 } });
      p.setDefaultTimeout(3000);
      const errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
      await p.addInitScript(() => {
        window.events = [];
        window.acquireVsCodeApi = () => ({
          postMessage: (m) => m.type !== "focus" && window.events.push(m),
          getState: () => undefined,
          setState: (s) => {
            window.saved = s;
          },
        });
        document.addEventListener("DOMContentLoaded", () => document.body.classList.add("vscode-dark"));
      });
      await p.goto(renderPage());
      const push = (data) => p.evaluate((data) => window.dispatchEvent(new MessageEvent("message", { data })), data);
      const last = () => p.evaluate(() => window.events.at(-1));
      const shot = (name) => shots && p.screenshot({ path: path.join(shots, `composer-${width}-${name}.png`) });
      const fits = async (name) => {
        const box = await p.locator(name).boundingBox();
        assert(box.x >= 0 && box.x + box.width <= width && box.y >= 0, `${name} stays on screen`);
      };
      await push({ kind: "init", folder: "demo", root: "/demo", sessionId: "", selection: { model: "opus", effort: "high" } });
      await push({ kind: "busy", busy: false });
      await push({ kind: "profiles", profiles: PROFILES, activeId: "work" });
      await push({ kind: "sessions", sessions: SESSIONS });
      await push({ kind: "capabilities", profileId: "personal", models: [], commands: [] });
      await push({ kind: "capabilities", profileId: "work", ...CAPABILITIES });
      assert.equal(await p.innerText("#modelLabel"), "Opus · High");

      await p.click("#model");
      await fits("#modelMenu");
      await shot("model");
      await p.click(".effort:has-text('Extra high')");
      assert.equal(await p.innerText("#modelLabel"), "Opus · Extra high");
      await p.click("#modelMenu button:has-text('Haiku')");
      assert.equal(await p.innerText("#modelLabel"), "Haiku");
      assert.equal(await p.locator(".effort").count(), 0);
      await p.keyboard.press("Escape");
      assert.equal(await p.isVisible("#modelMenu"), false);
      assert.deepEqual(await p.evaluate(() => [window.saved.model, window.saved.effort]), ["haiku", ""]);

      await p.click("#draft");
      await p.keyboard.type("/");
      assert.equal(await p.locator(".option").count(), 3);
      await fits("#suggest");
      await shot("commands");
      await p.keyboard.type("dep");
      await p.keyboard.press("Enter");
      assert.equal(await p.inputValue("#draft"), "/deploy ");
      assert.equal(await p.isVisible("#suggest"), false);
      await p.fill("#draft", "");
      await p.keyboard.type("/clear");
      await p.keyboard.press("Enter");
      assert.equal(await p.inputValue("#draft"), "");
      assert.deepEqual(await last(), { type: "session", sessionId: "" });

      await p.keyboard.type("Look at @ch");
      assert.deepEqual(await last(), { type: "searchFiles", query: "ch" });
      await push({ kind: "files", query: "c", files: [{ path: "stale.ts", folder: false }] });
      assert.equal(await p.isVisible("#suggest"), false);
      const files = [
        { path: "src/chat.ts", folder: false },
        { path: "my docs/chat notes.md", folder: false },
        { path: "src/chat/", folder: true },
      ];
      await push({ kind: "files", query: "ch", files });
      await fits("#suggest");
      await shot("files");
      await p.keyboard.press("Tab");
      assert.equal(await p.inputValue("#draft"), "Look at @src/chat.ts ");
      await p.keyboard.type("@ch");
      await push({ kind: "files", query: "ch", files });
      await p.click(".option:has-text('chat notes.md')");
      assert.equal(await p.inputValue("#draft"), 'Look at @src/chat.ts @"my docs/chat notes.md" ');
      await p.keyboard.type("@ch");
      await push({ kind: "files", query: "ch", files });
      await p.keyboard.press("Escape");
      assert.equal(await p.isVisible("#suggest"), false);
      await p.fill("#draft", "me@example");
      assert.notEqual((await last()).query, "example");

      const paste = (size) =>
        p.evaluate(async (size) => {
          const canvas = Object.assign(document.createElement("canvas"), { width: size, height: size / 2 });
          canvas.getContext("2d").fillRect(0, 0, size, size);
          const blob = await new Promise((done) => canvas.toBlob(done, "image/png"));
          const data = new DataTransfer();
          data.items.add(new File([blob], "a.png", { type: "image/png" }));
          document.querySelector("#draft").dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
        }, size);
      await p.fill("#draft", "");
      assert.equal(await p.isDisabled("#send"), true);
      await paste(40);
      await p.waitForSelector("#images .thumb");
      await paste(3000);
      await p.waitForFunction(() => document.querySelectorAll("#images .thumb").length === 2);
      assert.equal(await p.evaluate(() => document.querySelectorAll("#images img")[1].naturalWidth), 2000);
      await shot("images");
      await p.click("#images .thumb:nth-child(2) .remove");
      assert.equal(await p.isDisabled("#send"), false);
      await p.click("#send");
      const sent = await last();
      assert.equal(sent.type, "send");
      assert.equal(sent.model, "haiku");
      assert.equal(sent.images.length, 1);
      assert.equal(sent.images[0].mediaType, "image/png");

      await p.selectOption("#mode", "plan");
      await push({ kind: "busy", busy: true });
      await push({ kind: "turnStart", prompt: "", profileLabel: "Work", switched: false });
      assert.equal(await p.locator(".prompt .thumb").count(), 1);
      assert.equal(await p.isVisible("#images"), false);
      const questions = [
        { question: "Which color?", header: "Color", options: [{ label: "Red", description: "Warm" }, { label: "Blue" }] },
        { question: "Which sizes?", multiSelect: true, options: [{ label: "Small" }, { label: "Large" }] },
      ];
      await push({ kind: "tool", tool: { id: "q", name: "AskUserQuestion", state: "Requested", input: { questions } } });
      await push({ kind: "permission", request: { token: "q", name: "AskUserQuestion", input: { questions } } });
      assert.equal(await p.isDisabled("#allow"), true);
      await p.click(".choice:has-text('Red')");
      await p.click(".choice:has-text('Small')");
      await shot("question");
      await p.click(".choice:has-text('Large')");
      assert.equal(await p.isDisabled("#allow"), false);
      assert.equal(await p.locator(".own:visible").count(), 0);
      await p.locator(".choice:has-text('Something else')").first().click();
      assert.equal(await p.isDisabled("#allow"), true);
      await p.keyboard.type("Green");
      await p.click("#allow");
      const answers = { "Which color?": "Green", "Which sizes?": "Small, Large" };
      assert.deepEqual(await last(), { type: "decision", token: "q", allow: true, answers });
      await push({ kind: "dismiss", token: "q" });
      await push({ kind: "tool", tool: { id: "q", state: "Completed", output: "ok", answers } });
      assert.match(await p.innerText(".asked >> nth=0"), /Which color\?\s+Green/);

      const plan = { plan: "# Add a button\n\n1. Edit `a.ts`\n2. Test it" };
      await push({ kind: "tool", tool: { id: "p", name: "ExitPlanMode", state: "Requested", input: plan } });
      await push({ kind: "permission", request: { token: "p1", name: "ExitPlanMode", input: plan } });
      assert.equal(await p.innerText("#payload h1"), "Add a button");
      await shot("plan");
      await p.fill(".feedback", "Add docs");
      await p.click("#deny");
      const feedback = "The user wants changes to the plan before you start: Add docs";
      assert.deepEqual(await last(), { type: "decision", token: "p1", allow: false, feedback });
      assert.equal(await p.inputValue("#mode"), "plan");
      await push({ kind: "dismiss", token: "p1" });
      await push({ kind: "permission", request: { token: "p2", name: "ExitPlanMode", input: plan } });
      await p.click("#allow");
      assert.deepEqual(await last(), { type: "decision", token: "p2", allow: true });
      assert.equal(await p.inputValue("#mode"), "ask");
      await push({ kind: "dismiss", token: "p2" });
      await push({ kind: "compacted" });
      await push({ kind: "error", message: "Failed", turnFailed: true });
      await push({ kind: "busy", busy: false });
      assert.equal(await p.locator("#images .thumb").count(), 1);
      await shot("after");

      await push({ kind: "capabilities", profileId: "work", models: CAPABILITIES.models.slice(0, 2), commands: [] });
      assert.equal(await p.innerText("#modelLabel"), "Default model");
      assert.equal(await p.evaluate(() => document.body.scrollWidth <= innerWidth), true);
      assert.deepEqual(errors, []);
      console.log("composer", width, "passed");
      await p.close();
    }
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

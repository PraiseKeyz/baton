const { chromium } = require("playwright-core"),
  assert = require("node:assert/strict");
const path = require("path"),
  { pathToFileURL } = require("url");
(async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    for (const width of [1140, 380]) {
      const p = await browser.newPage({ viewport: { width, height: 760 } });
      p.setDefaultTimeout(3000);
      const errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      await p.addInitScript(() => {
        window.events = [];
        window.acquireVsCodeApi = () => ({
          postMessage(m) {
            window.events.push(m);
          },
        });
      });
      await p.goto(pathToFileURL(path.resolve(__dirname, "../chat.html")).href);
      const push = (data) =>
        p.evaluate(
          (data) => window.dispatchEvent(new MessageEvent("message", { data })),
          data,
        );
      const last = () => p.evaluate(() => window.events.at(-1));
      assert.equal((await last()).type, "refresh");
      await push({
        folder: "demo",
        active: "test@example.org",
        email: "test@example.org",
        sessions: [
          {
            id: "test",
            time: Date.now(),
            label: "2 MB",
            title: "Fix checkout",
          },
        ],
        busy: false,
      });
      await p.fill("#draft", "Test");
      await p.keyboard.press("Shift+Enter");
      await p.keyboard.type("next");
      await p.keyboard.press("Enter");
      assert.equal((await last()).text, "Test\nnext");
      await push({ busy: true, prompt: "Test\nnext" });
      await push({ block: "1:0", delta: "**Hello**" });
      await p.waitForSelector(".markdown strong");
      await push({ block: "1:0", delta: " world" });
      await push({
        tool: {
          name: "Bash",
          id: "t",
          state: "Requested",
          input: { command: "printf ok" },
        },
      });
      await push({
        permission: {
          name: "Bash",
          token: "1",
          input: { command: "printf ok" },
        },
      });
      await p.click("#deny");
      assert.equal((await last()).allow, false);
      await push({ dismiss: "1" });
      await push({
        permission: {
          name: "Edit",
          token: "2",
          input: {
            file_path: "example.ts",
            old_string: "old",
            new_string: "new",
          },
        },
      });
      await p.click("#allow");
      assert.equal((await last()).allow, true);
      await push({ dismiss: "2" });
      await push({ tool: { id: "t", state: "Completed", output: "ok" } });
      await p.click(".tool summary");
      await p.fill("#draft", "next prompt");
      await push({ reply: "Hello world", id: "test", busy: false });
      assert.equal(await p.inputValue("#draft"), "next prompt");
      assert.equal(await p.locator(".markdown").count(), 1);
      assert.match(await p.innerText(".markdown"), /Hello world/);
      assert.equal(
        await p.evaluate(() => document.body.scrollWidth <= innerWidth),
        true,
      );
      await p.selectOption("#mode", "read");
      await p.focus("#draft");
      await p.keyboard.press("Meta+Enter");
      assert.equal((await last()).mode, "read");
      await push({ busy: true, prompt: "next prompt" });
      await p.keyboard.press("Escape");
      assert.equal((await last()).type, "stop");
      assert.deepEqual(errors, []);
      console.log(width, "passed");
      await p.close();
    }
  } finally {
    await browser.close();
  }
})();

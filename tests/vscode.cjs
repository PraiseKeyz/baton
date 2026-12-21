const { _electron: electron } = require("playwright-core");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const shots = process.env.BATON_SCREENSHOTS;
const mac = process.platform === "darwin";

function findVsCode() {
  if (process.env.BATON_TEST_VSCODE) return process.env.BATON_TEST_VSCODE;
  const folder = "/Applications/Visual Studio Code.app/Contents/MacOS";
  if (mac && fs.existsSync(folder)) return path.join(folder, fs.readdirSync(folder)[0]);
  throw new Error("Set BATON_TEST_VSCODE to the full path of the VS Code executable");
}

const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "baton-vs-")));
const project = path.join(home, "demo");
fs.mkdirSync(project);
fs.writeFileSync(path.join(project, "alpha.ts"), "export const one = 1;\nexport const two = 2;\nexport const three = 3;\n");
fs.writeFileSync(path.join(project, "beta.ts"), "export const beta = true;\n");
const cli = path.join(home, "claude");
fs.copyFileSync(path.join(__dirname, "fixtures/fake-claude.cjs"), cli);
fs.chmodSync(cli, 0o755);
const data = path.join(home, "data");

function configure(extra = {}) {
  fs.mkdirSync(path.join(data, "User"), { recursive: true });
  fs.writeFileSync(
    path.join(data, "User/settings.json"),
    JSON.stringify({
      "baton.cliPath": cli,
      "window.menuStyle": "custom",
      "window.restoreWindows": "all",
      "workbench.startupEditor": "none",
      "workbench.editor.enablePreview": false,
      "telemetry.telemetryLevel": "off",
      "update.mode": "none",
      "extensions.ignoreRecommendations": true,
      ...extra,
    }),
  );
}

async function launch() {
  const env = { ...process.env, HOME: home, PATH: `${path.dirname(process.execPath)}${path.delimiter}${process.env.PATH}` };
  for (const key of Object.keys(env)) if (/^(ELECTRON_|VSCODE_|CLAUDE)/.test(key)) delete env[key];
  const app = await electron.launch({
    executablePath: findVsCode(),
    env,
    args: [
      project,
      `--extensionDevelopmentPath=${root}`,
      `--user-data-dir=${data}`,
      `--extensions-dir=${path.join(home, "ext")}`,
      "--disable-workspace-trust",
      "--skip-welcome",
      "--skip-release-notes",
      "--use-inmemory-secretstorage",
      "--disable-updates",
      "--no-sandbox",
    ],
  });
  const page = await app.firstWindow();
  page.setDefaultTimeout(8_000);
  await page.waitForSelector(".statusbar-item:has-text('Baton')", { timeout: 40_000 });
  return { app, page };
}

async function until(check, label, timeout = 8_000) {
  const end = Date.now() + timeout;
  let error;
  while (Date.now() < end) {
    try {
      const value = await check();
      if (value) return value;
    } catch (e) {
      error = e;
    }
    await new Promise((done) => setTimeout(done, 100));
  }
  throw new Error(`Timed out: ${label}${error ? ` (${error.message})` : ""}`);
}

async function chats(page) {
  const found = [];
  for (const frame of page.frames()) {
    try {
      if ((await frame.evaluate(() => document.querySelector("#folder")?.textContent)) === "demo") found.push(frame);
    } catch {}
  }
  return found;
}

const visible = (page) =>
  until(async () => {
    for (const frame of await chats(page)) {
      const owner = await frame.parentFrame().frameElement();
      if ((await owner.isVisible()) && (await frame.evaluate(() => !document.body.classList.contains("running") && innerWidth > 0)))
        return frame;
    }
    return undefined;
  }, "an idle visible chat");

async function command(page, title) {
  const input = page.locator(".quick-input-widget input");
  await until(async () => {
    if (!(await input.isVisible())) await page.keyboard.press("F1");
    await input.waitFor({ timeout: 1500 });
    return true;
  }, "the Command Palette");
  await input.fill(`>${title}`);
  await page.locator(".quick-input-list .monaco-list-row", { hasText: title }).first().click();
}

const groups = (page) => page.locator(".editor-group-container").count();
const tabs = (page) => page.locator(".tabs-container .tab").evaluateAll((all) => all.map((t) => t.querySelector(".label-name")?.textContent));
const explorer = (page, name) => page.locator(".explorer-folders-view .monaco-list-row", { hasText: name });
const shot = (page, name) => shots && page.screenshot({ path: path.join(shots, `vscode-${name}.png`) });
const step = (name) => console.log("ok", name);

(async () => {
  configure();
  let { app, page } = await launch();
  try {
    await explorer(page, "alpha.ts").click();
    await page.locator(".editor-actions [aria-label*='Open Chat']").first().click();
    let chat = await visible(page);
    assert.equal(await groups(page), 2);
    step("title bar button opens Baton beside the file");

    await page.locator(".editor-actions [aria-label*='Unlock Group']").first().waitFor();
    await shot(page, "beside");
    await explorer(page, "beta.ts").click();
    await until(async () => (await tabs(page)).includes("beta.ts"), "beta.ts tab");
    assert.equal(await groups(page), 2);
    assert.equal(await page.locator(".editor-group-container").first().locator(".tab").count(), 2);
    step("Baton's group is locked and files open in the code group");

    await page.locator(".tab", { hasText: "alpha.ts" }).click();
    await page.locator(".view-line", { hasText: "two" }).click();
    await page.keyboard.press("Home");
    await page.keyboard.press("Shift+ArrowDown");
    await page.keyboard.press("Alt+Shift+K");
    await until(async () => (await chat.inputValue("#draft")).includes('Project file: "alpha.ts", line 2\n'), "selection in draft");
    step("the shortcut adds the selected lines");

    await page.locator(".tab", { hasText: "beta.ts" }).click();
    await explorer(page, "beta.ts").click({ button: "right" });
    await page.locator(".context-view .action-label, .monaco-menu .action-label", { hasText: "Add File to Baton" }).first().click();
    await until(async () => (await chat.inputValue("#draft")).includes('Project file: "beta.ts"\n'), "file in draft");
    step("the Explorer menu adds a file");

    await until(() => chat.evaluate(() => document.hasFocus() && document.activeElement?.id === "draft"), "focus in the chat");
    const before = await chat.inputValue("#draft");
    await page.keyboard.press("Alt+Shift+J");
    await until(() => page.evaluate(() => Boolean(document.activeElement?.closest(".monaco-editor"))), "focus in the code");
    await new Promise((done) => setTimeout(done, 300));
    await page.keyboard.press("Alt+Shift+J");
    await until(() => chat.evaluate(() => document.hasFocus() && document.activeElement?.id === "draft"), "focus back in the chat");
    assert.equal(await chat.inputValue("#draft"), before);
    step("the shortcut switches between code and chat");

    await chat.fill("#draft", "First question");
    await chat.press("#draft", "Enter");
    await chat.waitForSelector("text=Reply to First question");
    await until(async () => (await tabs(page)).some((t) => t?.startsWith("First question")), "tab title");
    step("the tab is named after its conversation");

    await visible(page);
    await chat.click("#model");
    await chat.click("#modelMenu button:has-text('Opus')");
    await chat.click(".effort:has-text('High')");
    await chat.click("#draft");
    await page.keyboard.type("/dep");
    await chat.waitForSelector(".option:has-text('/deploy')");
    await chat.fill("#draft", "");
    await page.keyboard.type("Flags @alp");
    await chat.waitForSelector(".option:has-text('alpha.ts')");
    await page.keyboard.press("Enter");
    assert.equal(await chat.inputValue("#draft"), "Flags @alpha.ts ");
    await shot(page, "composer");
    await page.keyboard.press("Enter");
    await chat.waitForSelector("text=Reply to Flags @alpha.ts with opus high");
    step("the model, effort, commands and project files reach the composer and Claude");

    await visible(page);
    await chat.fill("#draft", "Edit alpha.ts");
    await chat.press("#draft", "Enter");
    await chat.waitForSelector("text=Reply to Edit alpha.ts");
    assert.equal(await chat.locator(".tool .diff .add").innerText().then((t) => t.includes("b")), true);
    await visible(page);
    await chat.click(".tool .file");
    await page.locator(".editor-group-container .tab.active", { hasText: "alpha.ts" }).waitFor();
    await page.locator(".statusbar-item", { hasText: "Ln 2, Col 1" }).waitFor();
    assert.equal(await groups(page), 2);
    step("a changed file opens at its line in the code group");
    await shot(page, "diff");
    await chat.fill("#draft", "Slow second question");
    await chat.press("#draft", "Enter");
    await chat.waitForSelector("body.running");
    await chat.click("#newTab");
    await until(async () => (await chats(page)).length === 2, "second chat");
    const second = await until(async () => (await chats(page)).find((f) => f !== chat), "second chat frame");
    assert.equal(await groups(page), 2);
    await until(() => second.evaluate(() => !document.body.classList.contains("running")), "second chat idle");
    if (!(await second.isVisible(".thread"))) await second.click("#open");
    await second.click(".thread");
    await until(() => second.evaluate(() => !document.body.classList.contains("running")), "history loaded");
    await second.fill("#draft", "Clash");
    await second.press("#draft", "Enter");
    await second.waitForSelector("text=running in another Baton chat");
    assert.equal(await second.inputValue("#draft"), "Clash");
    step("a conversation cannot run in two chats at once");

    await until(() => chat.evaluate(() => document.body.textContent.includes("Reply to Slow second question")), "slow reply");
    await until(() => second.evaluate(() => !document.body.classList.contains("running")), "second chat idle again");
    await second.press("#draft", "Enter");
    await second.waitForSelector("text=Reply to Clash");
    await until(() => chat.evaluate(() => document.body.textContent.includes("Continued in another Baton chat")), "handover note");
    step("a second chat can take over a finished conversation");
    await shot(page, "two-chats");

    await until(() => second.evaluate(() => !document.body.classList.contains("running")), "second chat idle");
    await second.fill("#draft", "Half-written message");
    await second.selectOption("#mode", "read");
    await new Promise((done) => setTimeout(done, 1500));
    await app.close();

    ({ app, page } = await launch());
    chat = await visible(page);
    await until(async () => (await chat.inputValue("#draft")) === "Half-written message", "restored draft");
    assert.equal(await chat.inputValue("#mode"), "read");
    await until(async () => (await chat.innerText("#modelLabel")) === "Opus · High", "restored model");
    await chat.waitForSelector("text=Reply to Clash");
    assert.equal((await tabs(page)).filter((t) => t?.startsWith("First question")).length, 2);
    step("chats, drafts and modes come back after a restart");
    await shot(page, "restored");

    const count = (await chats(page)).length;
    await command(page, "Baton: Open in Sidebar");
    await until(async () => (await chats(page)).length === count + 1, "docked chat");
    await page.locator(".part.auxiliarybar iframe, .webview").first().waitFor();
    await until(() => page.locator(".part.auxiliarybar").isVisible(), "sidebar visible");
    step("Baton docks in the sidebar");
    await shot(page, "sidebar");
  } catch (error) {
    if (shots) await page.screenshot({ path: path.join(shots, "vscode-failure.png") }).catch(() => undefined);
    throw error;
  } finally {
    await app.close().catch(() => undefined);
    fs.rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

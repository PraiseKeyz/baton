const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const path = require("node:path");
const { PROFILES, SESSIONS, renderPage } = require("./fixtures/page.cjs");

const shots = process.env.BATON_SCREENSHOTS;
const WIDTHS = [180, 200, 220, 240, 260, 280, 300, 320, 340, 360, 380, 420, 480, 540, 600, 700, 760, 900];
const LONG = "Client Workspace Northern Region";

function problems() {
  const found = [];
  const shown = (e) => {
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && e.checkVisibility();
  };
  const name = (e) => e.id || e.textContent.trim().slice(0, 20) || e.className;
  if (document.documentElement.scrollWidth > innerWidth) found.push("page scrolls sideways");
  const feed = document.querySelector("#feed");
  if (feed.scrollWidth > feed.clientWidth + 1) found.push("conversation scrolls sideways");
  for (const row of document.querySelectorAll(
    "header, .box > .row, .foot, .facts, .files, #review .row, #limit .row, dialog[open] .row",
  )) {
    if (!shown(row)) continue;
    const bounds = row.getBoundingClientRect();
    const items = [...row.children].filter((e) => shown(e) && getComputedStyle(e).position !== "absolute");
    for (const [i, item] of items.entries()) {
      const a = item.getBoundingClientRect();
      if (a.right > bounds.right + 1 || a.left < bounds.left - 1) found.push(`${name(item)} leaves its row`);
      for (const other of items.slice(i + 1)) {
        const b = other.getBoundingClientRect();
        if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1)
          found.push(`${name(item)} overlaps ${name(other)}`);
      }
    }
  }
  for (const button of document.querySelectorAll("button")) {
    if (!shown(button) || button.closest("aside")) continue;
    const parent = button.getBoundingClientRect();
    if (parent.right > innerWidth + 1) found.push(`${name(button)} is off screen`);
    for (const child of button.children)
      if (shown(child) && child.getBoundingClientRect().right > parent.right + 1) found.push(`${name(button)} spills out`);
  }
  const chip = document.querySelector("#who");
  if (shown(chip) && chip.getBoundingClientRect().right > chip.parentElement.getBoundingClientRect().right + 1)
    found.push("account button leaves its slot");
  const send = document.querySelector("#send");
  if (shown(chip) && shown(send)) {
    const [a, b] = [chip.getBoundingClientRect(), send.getBoundingClientRect()];
    if (a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom) found.push("account button overlaps Send");
  }
  const headline =document.querySelector("#headline").getBoundingClientRect();
  if (headline.width < 60) found.push("title is squashed");
  const mode = document.querySelector("#mode");
  if (shown(mode) && mode.getBoundingClientRect().width < 80) found.push("mode is squashed");
  return found;
}

(async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  const failures = [];
  try {
    const p = await browser.newPage({ viewport: { width: 380, height: 760 } });
    p.setDefaultTimeout(3000);
    await p.addInitScript(() => {
      window.acquireVsCodeApi = () => ({ postMessage() {}, getState() {}, setState() {} });
      document.addEventListener("DOMContentLoaded", () => document.body.classList.add("vscode-dark"));
    });
    await p.goto(renderPage());
    const push = (data) => p.evaluate((data) => window.dispatchEvent(new MessageEvent("message", { data })), data);
    const sweep = async (state) => {
      for (const width of WIDTHS) {
        await p.setViewportSize({ width, height: 760 });
        const found = await p.evaluate(problems);
        if (found.length) failures.push(`${state} at ${width}px: ${[...new Set(found)].join(", ")}`);
        if (shots && [200, 260, 340, 480].includes(width))
          await p.screenshot({ path: path.join(shots, `responsive-${state}-${width}.png`) });
      }
    };
    await push({ kind: "init", folder: "demo", root: "/demo", sessionId: "" });
    await push({ kind: "busy", busy: false });
    await push({ kind: "sessions", sessions: SESSIONS });
    await push({ kind: "profiles", profiles: PROFILES, activeId: "default" });
    await sweep("empty");
    await push({ kind: "profiles", profiles: PROFILES.map((x) => ({ ...x, label: LONG })), activeId: "work" });
    await p.selectOption("#mode", "rules");
    await sweep("long-name");
    await push({ kind: "busy", busy: true });
    await push({ kind: "turnStart", prompt: "A question about the checkout", profileLabel: LONG, switched: false });
    const wide = "const value = ".padEnd(200, "x");
    for (let i = 0; i < 8; i++)
      await push({
        kind: "tool",
        tool: {
          id: `e${i}`,
          name: "Edit",
          state: "Completed",
          input: { file_path: `/demo/src/a-rather-long-component-file-name-${i}.ts`, old_string: "a", new_string: wide },
        },
      });
    await push({ kind: "delta", block: "1:0", text: "Changed every file." });
    await push({ kind: "tool", tool: { name: "Bash", id: "t", state: "Requested", input: { command: "printf ok" } } });
    await push({ kind: "permission", request: { name: "Bash", token: "1", input: { command: "printf ok" } } });
    await sweep("permission");
    await push({ kind: "dismiss", token: "1" });
    await push({ kind: "error", message: "Claude AI usage limit reached.", limitReached: true, turnFailed: true });
    await push({ kind: "busy", busy: false });
    await sweep("limit");
    await p.click("#steps");
    await p.click("#steps");
    await push({ kind: "showAccounts" });
    await sweep("accounts");
    assert.deepEqual(failures, []);
    console.log(`${WIDTHS.length} widths passed in 5 states`);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});

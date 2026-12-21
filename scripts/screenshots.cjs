const { chromium } = require("playwright-core");
const path = require("node:path");
const { CAPABILITIES, PROFILES, renderPage } = require("../tests/fixtures/page.cjs");

const out = path.resolve(__dirname, "../docs/images");
const now = new Date(2026, 11, 21, 10, 24);
const at = (daysAgo, hour, minute) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo, hour, minute).getTime();
const owned = (id, title, time, owner) => ({
  id,
  title,
  time,
  size: 640_000,
  ownerProfileId: owner,
  ownerLabel: owner === "work" ? "Work" : "Personal",
});
const SESSIONS = [
  owned("s1", "Fix the checkout total", at(0, 10, 24), "work"),
  owned("s2", "Review the sign-in flow", at(0, 9, 10), "work"),
  owned("s3", "Plan the dashboard", at(1, 16, 20), "personal"),
  owned("s4", "Speed up product search", at(1, 11, 5), "work"),
];
const prompt = "The total is wrong when a discount code is used. Can you fix it?";
const file = "/shop/src/cart/total.ts";
const test = "npm test -- cart";
const diff = {
  added: 2,
  removed: 1,
  hunks: [
    {
      start: 12,
      lines: [
        " export function total(cart: Cart): number {",
        "   const items = subtotal(cart.items);",
        "-  return items + tax(items) - cart.discount;",
        "+  const discounted = Math.max(0, items - cart.discount);",
        "+  return discounted + tax(discounted);",
        " }",
      ],
    },
  ],
};
const plan = `# Add gift cards to checkout

1. Add a \`giftCard\` field to the cart in \`src/cart/types.ts\`
2. Check the card's balance before payment in \`src/checkout/pay.ts\`
3. Show the remaining amount in the order summary
4. Test an empty card, a partly used card and a card that covers the whole order`;

async function open(browser, theme, height) {
  const page = await browser.newPage({ viewport: { width: 1140, height }, deviceScaleFactor: 2 });
  await page.clock.setFixedTime(now);
  page.setDefaultTimeout(3000);
  page.on("pageerror", (error) => {
    throw error;
  });
  await page.addInitScript((theme) => {
    window.acquireVsCodeApi = () => ({ postMessage() {}, getState() {}, setState() {} });
    document.addEventListener("DOMContentLoaded", () => document.body.classList.add(`vscode-${theme}`));
  }, theme);
  await page.goto(renderPage());
  const push = (...messages) =>
    page.evaluate((all) => {
      for (const data of all) window.dispatchEvent(new MessageEvent("message", { data }));
    }, messages);
  await push(
    { kind: "init", folder: "shop", root: "/shop", sessionId: "", selection: { model: "opus", effort: "high" } },
    { kind: "busy", busy: false },
    { kind: "profiles", profiles: PROFILES, activeId: "work" },
    { kind: "sessions", sessions: SESSIONS },
    { kind: "capabilities", profileId: "work", ...CAPABILITIES },
  );
  const save = async (name) => {
    await page.evaluate(() => document.activeElement?.blur());
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(out, `${name}.png`), animations: "disabled", caret: "hide" });
    console.log("saved", name);
  };
  return { page, push, save };
}

async function conversation(push) {
  await push(
    { kind: "busy", busy: true },
    { kind: "turnStart", prompt, profileLabel: "Work", switched: false },
    { kind: "delta", block: "1", text: "I'll look at how the total is worked out." },
    { kind: "tool", tool: { id: "read", name: "Read", state: "Requested", input: { file_path: file } } },
    { kind: "tool", tool: { id: "read", state: "Completed", output: "" } },
    { kind: "delta", block: "2", text: "Tax is charged on the full price, before the discount comes off." },
    { kind: "tool", tool: { id: "edit", name: "Edit", state: "Requested", input: { file_path: file } } },
    { kind: "tool", tool: { id: "edit", state: "Completed", output: "", diff } },
    { kind: "tool", tool: { id: "test", name: "Bash", state: "Requested", input: { command: test, description: "Run the cart tests" } } },
    { kind: "tool", tool: { id: "test", state: "Completed", output: "14 passed" } },
    { kind: "delta", block: "3", text: "Fixed. Tax now applies **after** the discount, and the total can't go below zero." },
    { kind: "turnEnd", sessionId: "s1", reply: "Fixed.", durationMs: 21_000 },
    { kind: "sessions", sessions: SESSIONS },
    { kind: "busy", busy: false },
  );
}

(async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const chat = await open(browser, "dark", 890);
    await conversation(chat.push);
    await chat.save("chat-dark");

    const next = "Now add a test for a discount larger than the order";
    await chat.push(
      { kind: "busy", busy: true },
      { kind: "turnStart", prompt: next, profileLabel: "Work", switched: false },
      { kind: "error", message: "Claude AI usage limit reached.", limitReached: true, turnFailed: true },
      { kind: "busy", busy: false },
    );
    await chat.save("limit-dark");

    const planning = await open(browser, "dark", 820);
    await planning.page.selectOption("#mode", "plan");
    await planning.push(
      { kind: "busy", busy: true },
      { kind: "turnStart", prompt: "Let customers pay with a gift card", profileLabel: "Work", switched: false },
      { kind: "tool", tool: { id: "find", name: "Grep", state: "Requested", input: { pattern: "discount", path: "src" } } },
      { kind: "tool", tool: { id: "find", state: "Completed", output: "src/cart/total.ts\nsrc/cart/types.ts\nsrc/checkout/pay.ts" } },
      { kind: "delta", block: "1", text: "Gift cards can follow the same path as discount codes. Here's my plan." },
      { kind: "permission", request: { token: "plan", name: "ExitPlanMode", input: { plan } } },
    );
    await planning.save("plan-dark");

    const accounts = await open(browser, "light", 760);
    await conversation(accounts.push);
    await accounts.push({ kind: "showAccounts" });
    await accounts.save("accounts-light");
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

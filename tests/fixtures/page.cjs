const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const root = path.resolve(__dirname, "../..");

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

module.exports = { PROFILES, SESSIONS, renderPage };

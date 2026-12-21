const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { prepareProfileDir, removeProfileDir, isManagedProfileDir } = require("../../dist/profiles/layout");
const { listSessions, projectFolder } = require("../../dist/sessions/index");
const { historyPage } = require("../../dist/sessions/history");
const { isCrossAccount } = require("../../dist/sessions/ownership");
const { parseMessage } = require("../../dist/panel/parse-message");
const { compareVersions, parseVersion } = require("../../dist/cli/version");

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), "baton-unit-"));
const ids = ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"];

test("profile folders link shared Claude data and keep their own sign-in files", () => {
  const root = temp();
  const source = path.join(root, "claude");
  fs.mkdirSync(path.join(source, "skills"), { recursive: true });
  fs.writeFileSync(path.join(source, "settings.json"), "{}");
  const profiles = path.join(root, "profiles");
  const dir = path.join(profiles, "work");
  const report = prepareProfileDir(dir, { source });
  assert.deepEqual(report.conflicts, []);
  assert.deepEqual(report.unshared, []);
  for (const name of ["projects", "file-history", "skills", "settings.json"]) {
    assert(fs.lstatSync(path.join(dir, name)).isSymbolicLink(), name);
    assert.equal(fs.realpathSync(path.join(dir, name)), fs.realpathSync(path.join(source, name)));
  }
  assert(!fs.existsSync(path.join(dir, ".claude.json")));
  fs.writeFileSync(path.join(source, "CLAUDE.md"), "x");
  fs.mkdirSync(path.join(dir, "agents"));
  fs.mkdirSync(path.join(source, "agents"));
  const again = prepareProfileDir(dir, { source });
  assert.deepEqual(again.linked, ["CLAUDE.md"]);
  assert.deepEqual(again.conflicts, ["agents"]);
  fs.writeFileSync(path.join(source, "projects", "keep.txt"), "kept");
  removeProfileDir(dir, profiles);
  assert(!fs.existsSync(dir));
  assert.equal(fs.readFileSync(path.join(source, "projects", "keep.txt"), "utf8"), "kept");
});

test("only folders inside the profiles root count as managed", () => {
  const root = path.join(temp(), "profiles");
  assert(isManagedProfileDir(path.join(root, "a"), root));
  assert(!isManagedProfileDir(root, root));
  assert(!isManagedProfileDir(path.join(root, "..", "outside"), root));
  assert(!isManagedProfileDir(path.join(`${root}-other`, "a"), root));
  assert.throws(() => removeProfileDir(path.join(root, "..", "outside"), root), /does not manage/);
});

function writeSession(configDir, cwd, id, lines) {
  const folder = projectFolder(cwd, configDir);
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, `${id}.jsonl`), `${lines.map((l) => JSON.stringify(l)).join("\n")}\n`);
}

test("sessions list titles, owners and history for a project", () => {
  const configDir = temp();
  const cwd = "/work/my app";
  writeSession(configDir, cwd, ids[0], [
    { type: "session-owner", accountUuid: "acc-a", organizationUuid: "org-a", sessionId: ids[0] },
    { type: "user", sessionId: ids[0], message: { content: "First question" } },
    { type: "assistant", sessionId: ids[0], message: { content: [{ type: "text", text: "**Answer**" }] } },
    { type: "user", sessionId: ids[0], isMeta: true, message: { content: "hidden" } },
    { type: "ai-title", aiTitle: "Generated title" },
  ]);
  writeSession(configDir, cwd, ids[1], [{ type: "user", sessionId: ids[1], message: { content: "Old chat" } }]);
  fs.writeFileSync(path.join(projectFolder(cwd, configDir), "notes.jsonl"), "");
  const sessions = listSessions(cwd, configDir);
  assert.equal(sessions.length, 2);
  const owned = sessions.find((s) => s.id === ids[0]);
  assert.equal(owned.title, "Generated title");
  assert.deepEqual(owned.owner, { accountUuid: "acc-a", organizationUuid: "org-a" });
  assert.equal(sessions.find((s) => s.id === ids[1]).title, "Old chat");
  const page = historyPage(cwd, ids[0], undefined, configDir);
  assert.deepEqual(page.turns, [
    { role: "user", text: "First question" },
    { role: "assistant", text: "**Answer**" },
  ]);
  assert.throws(() => historyPage(cwd, "33333333-3333-4333-8333-333333333333", undefined, configDir));
});

test("cross-account detection compares account and organization", () => {
  const me = { email: "a@x", orgId: "org-a", orgName: "", plan: "", accountUuid: "acc-a" };
  assert.equal(isCrossAccount(undefined, me), false);
  assert.equal(isCrossAccount({ accountUuid: "acc-a", organizationUuid: "org-a" }, me), false);
  assert.equal(isCrossAccount({ accountUuid: "acc-b", organizationUuid: "org-a" }, me), true);
  assert.equal(isCrossAccount({ accountUuid: "acc-a", organizationUuid: "org-b" }, me), true);
  assert.equal(isCrossAccount({ accountUuid: "acc-a", organizationUuid: "org-a" }, { ...me, accountUuid: undefined }), true);
});

test("webview messages are validated before the host acts", () => {
  assert.deepEqual(parseMessage({ type: "refresh", extra: 1 }), { type: "refresh" });
  assert.equal(parseMessage({ type: "send", text: "hi", profileId: "p", mode: "sudo" }), undefined);
  assert.equal(parseMessage({ type: "send", text: "  ", profileId: "p", mode: "ask" }), undefined);
  assert.deepEqual(parseMessage({ type: "send", text: "hi", profileId: "p", mode: "read" }), {
    type: "send",
    sessionId: "",
    profileId: "p",
    text: "hi",
    mode: "read",
  });
  assert.deepEqual(parseMessage({ type: "decision", token: "t", allow: "yes" }), {
    type: "decision",
    token: "t",
    allow: false,
  });
  assert.equal(parseMessage({ type: "removeProfile" }), undefined);
  assert.equal(parseMessage("refresh"), undefined);
});

test("CLI versions sort numerically", () => {
  assert.equal(parseVersion("2.1.353 (Claude Code)"), "2.1.353");
  assert(compareVersions("2.1.353", "2.1.99") > 0);
  assert.equal(compareVersions("2.1.0", "2.1.0"), 0);
});

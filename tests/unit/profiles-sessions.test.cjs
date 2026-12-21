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
  assert.deepEqual(page.items, [
    { kind: "user", text: "First question", time: undefined },
    { kind: "text", text: "**Answer**" },
  ]);
  assert.throws(() => historyPage(cwd, "33333333-3333-4333-8333-333333333333", undefined, configDir));
});

test("history keeps steps with their results, diffs and account changes", () => {
  const configDir = temp();
  const cwd = "/work/steps";
  const sessionId = ids[0];
  const owner = (account) => ({ type: "session-owner", accountUuid: account, organizationUuid: "org", sessionId });
  const call = (id, name, input) => ({ type: "assistant", sessionId, message: { content: [{ type: "tool_use", id, name, input }] } });
  const result = (id, content, extra = {}) => ({
    type: "user",
    sessionId,
    message: { content: [{ type: "tool_result", tool_use_id: id, content, is_error: extra.failed }] },
    toolUseResult: extra.details,
  });
  writeSession(configDir, cwd, sessionId, [
    owner("acc-a"),
    {
      type: "user",
      sessionId,
      timestamp: "2026-12-21T10:00:00.000Z",
      message: { content: "<ide_opened_file>secret.ts</ide_opened_file>Change it" },
    },
    { type: "assistant", sessionId, message: { content: [{ type: "thinking", thinking: "" }] } },
    call("t1", "Bash", { command: "false", description: "Run it" }),
    result("t1", [{ type: "text", text: "boom" }], { failed: true }),
    call("t2", "Edit", { file_path: "/work/steps/a.ts", old_string: "a", new_string: "b" }),
    result("t2", "done", { details: { structuredPatch: [{ oldStart: 4, newStart: 4, lines: [" x", "-a", "+b", "+c"] }] } }),
    owner("acc-b"),
    { type: "user", sessionId, message: { content: "[Request interrupted by user]" } },
    call("t3", "Read", { file_path: "/work/steps/a.ts" }),
  ]);
  const { items, cursor } = historyPage(cwd, sessionId, undefined, configDir);
  assert.equal(cursor, 0);
  assert.deepEqual(
    items.map((i) => i.kind),
    ["user", "thinking", "tool", "tool", "owner", "note", "tool"],
  );
  assert.deepEqual(items[0], { kind: "user", text: "Change it", time: Date.parse("2026-12-21T10:00:00.000Z") });
  assert.equal(items[2].tool.state, "Failed");
  assert.equal(items[2].tool.output, "boom");
  assert.deepEqual(items[3].tool.diff, { added: 2, removed: 1, hunks: [{ start: 4, lines: [" x", "-a", "+b", "+c"] }] });
  assert.deepEqual(items[4].owner, { accountUuid: "acc-b", organizationUuid: "org" });
  assert.equal(items[6].tool.state, "Ended");
});

test("history shows commands and images the way they were sent", () => {
  const configDir = temp();
  const cwd = "/work/commands";
  const sessionId = ids[0];
  const user = (content, extra) => ({ type: "user", sessionId, message: { content }, ...extra });
  writeSession(configDir, cwd, sessionId, [
    user("<command-message>hello</command-message>\n<command-name>/hello</command-name>\n<command-args>Bob</command-args>"),
    user("expanded prompt", { isMeta: true }),
    user("<local-command-stdout>All good</local-command-stdout>"),
    user([{ type: "text", text: "Look" }, { type: "image" }, { type: "text", text: "[Image: source: /tmp/1.png]" }]),
  ]);
  const { items } = historyPage(cwd, sessionId, undefined, configDir);
  assert.deepEqual(items, [
    { kind: "user", text: "/hello Bob", time: undefined },
    { kind: "text", text: "All good" },
    { kind: "user", text: "Look", time: undefined, images: 1 },
  ]);
});

test("history pages join up without losing or repeating steps", () => {
  const configDir = temp();
  const cwd = "/work/pages";
  const sessionId = ids[0];
  const lines = [];
  for (let i = 0; i < 200; i++)
    lines.push(
      { type: "assistant", sessionId, message: { content: [{ type: "tool_use", id: `t${i}`, name: "Bash", input: { command: `${i}` } }] } },
      { type: "user", sessionId, message: { content: [{ type: "tool_result", tool_use_id: `t${i}`, content: `${i}` }] } },
    );
  writeSession(configDir, cwd, sessionId, lines);
  const seen = [];
  let before;
  do {
    const page = historyPage(cwd, sessionId, before, configDir);
    seen.unshift(...page.items);
    before = page.cursor;
  } while (before);
  assert.deepEqual(
    seen.map((i) => i.tool.id),
    Array.from({ length: 200 }, (_, i) => `t${i}`),
  );
  assert(seen.every((i) => i.tool.state === "Completed" && i.tool.output === i.tool.input.command));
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
    images: [],
    model: "",
    effort: "",
  });
  const send = (extra) => parseMessage({ type: "send", text: "", profileId: "p", mode: "read", ...extra });
  const image = { mediaType: "image/png", data: "AAAA" };
  assert.equal(send({ images: [image] }).images.length, 1);
  assert.equal(send({ images: [{ ...image, mediaType: "image/svg+xml" }] }), undefined);
  assert.equal(send({ images: [{ ...image, data: "<svg>" }] }), undefined);
  assert.equal(send({ images: Array(11).fill(image) }), undefined);
  assert.equal(send({ images: [image], model: "--dangerously", effort: "x y" }).model, "");
  assert.equal(send({ images: [image], model: "claude-opus-5[1m]", effort: "high" }).model, "claude-opus-5[1m]");
  assert.deepEqual(parseMessage({ type: "decision", token: "t", allow: "yes" }), {
    type: "decision",
    token: "t",
    allow: false,
    answers: undefined,
    feedback: undefined,
  });
  assert.deepEqual(parseMessage({ type: "decision", token: "t", allow: true, answers: { a: "b", c: 1 } }).answers, { a: "b" });
  assert.deepEqual(parseMessage({ type: "openFile", path: "src/a.ts", line: 4 }), { type: "openFile", path: "src/a.ts", line: 4 });
  assert.equal(parseMessage({ type: "openFile", path: "a.ts", line: -1 }).line, undefined);
  assert.equal(parseMessage({ type: "openFile", path: "\\\\server\\share\\a.ts" }), undefined);
  assert.equal(parseMessage({ type: "openFile", path: "" }), undefined);
  assert.equal(parseMessage({ type: "removeProfile" }), undefined);
  assert.equal(parseMessage("refresh"), undefined);
});

test("CLI versions sort numerically", () => {
  assert.equal(parseVersion("2.1.353 (Claude Code)"), "2.1.353");
  assert(compareVersions("2.1.353", "2.1.99") > 0);
  assert.equal(compareVersions("2.1.0", "2.1.0"), 0);
});

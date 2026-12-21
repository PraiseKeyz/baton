const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { projectPath, selectedLines } = require("../../dist/panel/reference");
const { parseMessage } = require("../../dist/panel/parse-message");

test("references stay inside the project", () => {
  const root = path.resolve("/work/demo");
  assert.equal(projectPath(root, path.join(root, "src", "a.ts")), "src/a.ts");
  assert.equal(projectPath(root, path.join(root, "..notes")), "..notes");
  assert.equal(projectPath(root, root), ".");
  assert.throws(() => projectPath(root, path.resolve("/work/other/a.ts")));
  assert.throws(() => projectPath(root, path.resolve("/work/demo-two/a.ts")));
});

test("selected lines are one-based and skip an untouched last line", () => {
  assert.deepEqual(selectedLines({ startLine: 1, endLine: 2, endCharacter: 0 }), [2, 2]);
  assert.deepEqual(selectedLines({ startLine: 1, endLine: 2, endCharacter: 4 }), [2, 3]);
  assert.deepEqual(selectedLines({ startLine: 4, endLine: 4, endCharacter: 0 }), [5, 5]);
});

test("chat tab messages are validated", () => {
  assert.deepEqual(parseMessage({ type: "openTab", sessionId: "" }), { type: "openTab", sessionId: "" });
  assert.equal(parseMessage({ type: "openTab" }), undefined);
  assert.equal(parseMessage({ type: "session", sessionId: 4 }), undefined);
  assert.deepEqual(parseMessage({ type: "focus", focused: "yes" }), { type: "focus", focused: false });
});

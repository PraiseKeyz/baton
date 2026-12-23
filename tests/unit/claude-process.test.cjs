const test = require("node:test");
const assert = require("node:assert/strict");
const { PassThrough } = require("node:stream");
const { EventEmitter } = require("node:events");
const path = require("node:path");
const { rankFiles } = require("../../dist/panel/rank-files");
const { buildArgs } = require("../../dist/runner/args");
const { readCapabilities } = require("../../dist/runner/capabilities");
const { ClaudeProcess } = require("../../dist/runner/claude-process");

function mock(mode = "ask", plansDir) {
  const child = Object.assign(new EventEmitter(), {
    stdin: new PassThrough(),
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    exitCode: null,
    kill() {
      child.exitCode = 0;
      child.emit("close");
      return true;
    },
  });
  const events = [];
  const replies = [];
  child.stdin.on("data", (d) => {
    for (const l of String(d).split("\n").filter(Boolean)) replies.push(JSON.parse(l));
  });
  const proc = new ClaudeProcess(child, mode, (e) => events.push(e), plansDir);
  const push = (o) => child.stdout.write(`${JSON.stringify(o)}\n`);
  const tick = () => new Promise((r) => setImmediate(r));
  return { child, proc, events, replies, push, tick };
}

function request(id, name) {
  return {
    type: "control_request",
    request_id: id,
    request: {
      subtype: "can_use_tool",
      tool_name: name,
      input: name === "Bash" ? { command: "printf ok" } : { file_path: "test", content: "ok" },
    },
  };
}

test("account switching is only passed for approved resumes", () => {
  const base = { sessionId: "a", mode: "ask" };
  assert(!buildArgs({ ...base, resume: false, allowAccountSwitch: false }).includes("--allow-account-switch"));
  assert(!buildArgs({ ...base, resume: true, allowAccountSwitch: false }).includes("--allow-account-switch"));
  const resumed = buildArgs({ ...base, resume: true, allowAccountSwitch: true });
  assert(resumed.includes("--allow-account-switch"));
  assert.equal(resumed[resumed.indexOf("--resume") + 1], "a");
  const fresh = buildArgs({ ...base, resume: false, allowAccountSwitch: true });
  assert.equal(fresh[fresh.indexOf("--session-id") + 1], "a");
  assert(!fresh.includes("--allow-account-switch"));
});

test("modes map to tools, settings and CLI permission modes", () => {
  const args = (mode) => buildArgs({ sessionId: "a", resume: true, mode, allowAccountSwitch: false });
  const read = args("read");
  assert.equal(read[read.indexOf("--tools") + 1], "Read,Glob,Grep,AskUserQuestion");
  assert(args("plan").includes("--settings"));
  assert.equal(args("plan")[args("plan").indexOf("--permission-mode") + 1], "plan");
  assert(!args("ask").includes("--model") && !args("ask").includes("--effort"));
  const picked = buildArgs({ sessionId: "a", resume: false, mode: "ask", allowAccountSwitch: false, model: "opus", effort: "high" });
  assert.equal(picked[picked.indexOf("--model") + 1], "opus");
  assert.equal(picked[picked.indexOf("--effort") + 1], "high");
  assert(args("ask").includes("--settings"));
  assert(!args("rules").includes("--settings"));
  assert.equal(args("rules")[args("rules").indexOf("--setting-sources") + 1], "user,project,local");
  assert.equal(args("auto")[args("auto").indexOf("--permission-mode") + 1], "auto");
  assert.equal(args("ask")[args("ask").indexOf("--permission-mode") + 1], "manual");
});

test("streams text before the result and ignores the assistant snapshot", async () => {
  const m = mock();
  const done = m.proc.send("hello");
  for (const text of ["h", "i"])
    m.push({ type: "stream_event", event: { type: "content_block_delta", index: 0, delta: { type: "text_delta", text } } });
  m.push({ type: "assistant", message: { content: [{ type: "text", text: "hi" }] } });
  m.push({ type: "result", result: "hi", session_id: "s" });
  assert.equal((await done).result, "hi");
  assert.equal(
    m.events.filter((e) => e.kind === "delta").map((e) => e.text).join(""),
    "hi",
  );
  assert.equal(m.replies[0].message.content, "hello");
});

test("one process answers several turns", async () => {
  const m = mock();
  const first = m.proc.send("one");
  m.push({ type: "result", result: "1" });
  assert.equal((await first).result, "1");
  assert(m.proc.alive);
  const second = m.proc.send("two");
  m.push({ type: "result", result: "2" });
  assert.equal((await second).result, "2");
  assert.deepEqual(
    m.replies.map((r) => r.message.content),
    ["one", "two"],
  );
});

test("the result of a leftover background task does not end the turn", async () => {
  const m = mock();
  const leftover = { type: "result", result: "", num_turns: 0, origin: { kind: "task-notification" } };
  const done = m.proc.send("has it finished?");
  await m.tick();
  m.push(leftover);
  await m.tick();
  assert(m.proc.busy);
  m.push({ type: "command_lifecycle", command_uuid: m.replies[0].uuid, state: "started" });
  m.push(request("a", "Bash"));
  await m.tick();
  assert.equal(m.events.filter((e) => e.kind === "permission").length, 1);
  m.push({ type: "result", result: "yes" });
  assert.equal((await done).result, "yes");

  const merged = m.proc.send("and now?");
  await m.tick();
  m.push({ type: "command_lifecycle", command_uuid: m.replies.at(-1).uuid, state: "started" });
  m.push({ ...leftover, result: "answered together" });
  assert.equal((await merged).result, "answered together");
});

test("a permission request outside a turn is denied instead of left waiting", async () => {
  const m = mock();
  m.push(request("a", "Bash"));
  await m.tick();
  assert.equal(m.replies[0].response.response.behavior, "deny");
  assert(!m.events.some((e) => e.kind === "permission"));
});

test("a second send while answering is refused", async () => {
  const m = mock();
  const first = m.proc.send("one");
  await assert.rejects(m.proc.send("two"), /still answering/);
  m.push({ type: "result", result: "1" });
  await first;
});

test("permission tokens are unique, cancellable and never replayed", async () => {
  const m = mock();
  const done = m.proc.send("go");
  m.push(request("a", "Write"));
  m.push(request("b", "Bash"));
  await m.tick();
  const [a, b] = m.events.filter((e) => e.kind === "permission").map((e) => e.request.token);
  m.push({ type: "control_cancel_request", request_id: "a" });
  await m.tick();
  m.proc.decide(a, true);
  m.proc.decide(b, true);
  m.proc.decide(b, true);
  await m.tick();
  const responses = m.replies.filter((r) => r.type === "control_response");
  assert.equal(responses.length, 1);
  assert.equal(responses[0].response.request_id, "b");
  assert.equal(responses[0].response.response.behavior, "allow");
  m.push({ type: "result", result: "ok" });
  await done;
});

test("read only denies mutating tools without asking", async () => {
  const m = mock("read");
  const done = m.proc.send("go");
  m.push(request("a", "Write"));
  await m.tick();
  const response = m.replies.find((r) => r.type === "control_response");
  assert.equal(response.response.response.behavior, "deny");
  assert(!m.events.some((e) => e.kind === "permission"));
  m.push({ type: "result", result: "ok" });
  await done;
});

const ask = (id, tool_name, input) => ({ type: "control_request", request_id: id, request: { subtype: "can_use_tool", tool_name, input } });

test("answers and plan feedback reach Claude", async () => {
  const m = mock("read");
  const done = m.proc.send("go", [{ mediaType: "image/png", data: "AAAA" }]);
  m.push(ask("q", "AskUserQuestion", { questions: [{ question: "Which?" }] }));
  m.push(ask("p", "ExitPlanMode", { plan: "x" }));
  await m.tick();
  const asked = m.events.filter((e) => e.kind === "permission");
  assert.deepEqual(asked.map((e) => e.request.name), ["AskUserQuestion"]);
  m.proc.decide(asked[0].request.token, true, { answers: { "Which?": "Red" } });
  await m.tick();
  const replies = m.replies.filter((r) => r.type === "control_response").map((r) => r.response);
  assert.equal(replies.find((r) => r.request_id === "p").response.behavior, "deny");
  assert.deepEqual(replies.find((r) => r.request_id === "q").response.updatedInput.answers, { "Which?": "Red" });
  assert.deepEqual(m.replies[0].message.content.map((c) => c.type), ["image", "text"]);
  m.push({ type: "result", result: "ok" });
  await done;

  const plan = mock("plan");
  const planned = plan.proc.send("go");
  plan.push(ask("p", "ExitPlanMode", { plan: "x" }));
  await plan.tick();
  plan.proc.decide(plan.events[0].request.token, false, { feedback: "Add tests" });
  await plan.tick();
  assert.equal(plan.replies.at(-1).response.response.message, "Add tests");
  assert.equal(plan.proc.leftPlanMode, false);
  plan.push(ask("p2", "ExitPlanMode", { plan: "y" }));
  await plan.tick();
  plan.proc.decide(plan.events.at(-1).request.token, true);
  assert.equal(plan.proc.leftPlanMode, true);
  plan.push({ type: "result", result: "ok" });
  await planned;
});

test("only Claude's own plan file is saved without asking", async () => {
  const plans = path.resolve("/home/me/.claude/plans");
  const m = mock("plan", plans);
  const done = m.proc.send("go");
  const files = [
    path.join(plans, "a.md"),
    path.join(plans, "a.sh"),
    `${plans}${path.sep}..${path.sep}settings.md`,
    path.join(plans, "sub", "a.md"),
    "plans/a.md",
  ];
  for (const [i, file_path] of files.entries()) m.push(ask(String(i), "Write", { file_path, content: "x" }));
  await m.tick();
  const allowed = m.replies.filter((r) => r.type === "control_response");
  assert.deepEqual(allowed.map((r) => r.response.request_id), ["0"]);
  assert.equal(m.events.filter((e) => e.kind === "permission").length, 4);
  m.push({ type: "result", result: "ok" });
  await done;
});

test("models and commands are read from Claude's own list", () => {
  const { models, commands } = readCapabilities({
    models: [{ value: "opus", displayName: "Opus", description: "Big", supportedEffortLevels: ["low", 3] }, { value: 4 }],
    commands: [
      { name: "compact", description: "Shorten", builtin: true },
      { name: "color", builtin: true },
      { name: "__hidden" },
      { name: "deploy", description: "Ship it", argumentHint: "<env>" },
    ],
  });
  assert.deepEqual(models, [{ value: "opus", name: "Opus", description: "Big", efforts: ["low"] }]);
  assert.deepEqual(commands.map((c) => c.name), ["compact", "deploy"]);
  assert.deepEqual(readCapabilities(undefined), { models: [], commands: [] });
});

test("file search prefers names, then paths, then loose matches", () => {
  const files = ["src/panel/chat.ts", "chat/readme.md", "src/cache/hat.ts", "docs/other.md"];
  assert.deepEqual(
    rankFiles(files, "chat", 10).map((f) => f.path),
    ["chat/", "src/panel/chat.ts", "chat/readme.md", "src/cache/hat.ts"],
  );
  assert.equal(rankFiles(files, "zzz", 10).length, 0);
  assert.equal(rankFiles(files, "", 2).length, 2);
});

test("background and control-character commands are denied", async () => {
  const m = mock();
  const done = m.proc.send("go");
  m.push({
    type: "control_request",
    request_id: "x",
    request: { subtype: "can_use_tool", tool_name: "Bash", input: { command: "ls\u001b[2J" } },
  });
  m.push({
    type: "control_request",
    request_id: "y",
    request: { subtype: "can_use_tool", tool_name: "Bash", input: { command: "sleep 9", run_in_background: true } },
  });
  await m.tick();
  const behaviors = m.replies.filter((r) => r.type === "control_response").map((r) => r.response.response.behavior);
  assert.deepEqual(behaviors, ["deny", "deny"]);
  m.push({ type: "result", result: "ok" });
  await done;
});

test("stop interrupts, dismisses prompts and rejects the turn", async () => {
  const m = mock();
  const done = m.proc.send("go");
  m.push(request("a", "Bash"));
  await m.tick();
  const token = m.events.find((e) => e.kind === "permission").request.token;
  m.proc.stop();
  m.proc.decide(token, true);
  assert.equal(m.replies.at(-1).request.subtype, "interrupt");
  assert(m.events.some((e) => e.kind === "dismiss" && e.token === token));
  m.child.emit("close");
  await assert.rejects(done, /stopped/);
  assert.equal(m.proc.alive, false);
});

test("an unexpected exit reports stderr and notifies listeners", async () => {
  const m = mock();
  let exited = false;
  m.proc.onExit(() => (exited = true));
  const done = m.proc.send("go");
  m.child.stderr.write("Not logged in");
  await m.tick();
  m.child.emit("close");
  await assert.rejects(done, /Not logged in/);
  assert(exited);
});

test("init reports the model and the mode Claude actually uses", async () => {
  const m = mock("auto");
  const done = m.proc.send("go");
  m.push({ type: "system", subtype: "init", model: "claude-opus", permissionMode: "auto" });
  await m.tick();
  assert.deepEqual(m.events[0], { kind: "model", model: "claude-opus", mode: "auto" });
  m.push({ type: "result", result: "ok" });
  await done;
});

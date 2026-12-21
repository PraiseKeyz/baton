const test = require("node:test");
const assert = require("node:assert/strict");
const { PassThrough } = require("node:stream");
const { EventEmitter } = require("node:events");
const { buildArgs } = require("../../dist/runner/args");
const { ClaudeProcess } = require("../../dist/runner/claude-process");

function mock(mode = "ask") {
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
  child.stdin.on("data", (d) =>
    String(d)
      .split("\n")
      .filter(Boolean)
      .forEach((l) => replies.push(JSON.parse(l))),
  );
  const proc = new ClaudeProcess(child, mode, (e) => events.push(e));
  const push = (o) => child.stdout.write(JSON.stringify(o) + "\n");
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
  assert.equal(read[read.indexOf("--tools") + 1], "Read,Glob,Grep");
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

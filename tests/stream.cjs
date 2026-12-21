const test = require("node:test");
const assert = require("node:assert/strict");
const { PassThrough } = require("node:stream");
const { EventEmitter } = require("node:events");
const { args, stream } = require("../dist/stream");
function mock(mode = "ask") {
  const child = Object.assign(new EventEmitter(), {
    stdin: new PassThrough(),
    stdout: new PassThrough(),
    stderr: new PassThrough(),
  });
  const events = [],
    replies = [];
  child.stdin.on("data", (d) => replies.push(JSON.parse(d)));
  const turn = stream(child, "hello", mode, (e) => events.push(e));
  const push = (o) => child.stdout.write(JSON.stringify(o) + "\n");
  const finish = () => {
    push({ type: "result", result: "hi" });
    child.emit("close");
    return turn.done;
  };
  return { child, turn, events, replies, push, finish };
}
test("only approved resume invocations use account switching", () => {
  assert(!args("a", false, "ask").includes("--allow-account-switch"));
  assert(args("a", true, "ask").includes("--allow-account-switch"));
  assert(args("a", true, "ask").includes("--include-partial-messages"));
  const read = args("a", true, "read");
  assert.equal(read[read.indexOf("--tools") + 1], "Read,Glob,Grep");
});
test("stream arrives before the result without echoing the assistant snapshot", async () => {
  const m = mock();
  for (const text of ["h", "i"])
    m.push({
      type: "stream_event",
      event: {
        type: "content_block_delta",
        index: 0,
        delta: { type: "text_delta", text },
      },
    });
  m.push({
    type: "assistant",
    message: { content: [{ type: "text", text: "hi" }] },
  });
  assert.equal(m.events.map((o) => o.delta).join(""), "hi");
  assert.equal((await m.finish()).result, "hi");
});
function request(id, name) {
  return {
    type: "control_request",
    request_id: id,
    request: {
      subtype: "can_use_tool",
      tool_name: name,
      input:
        name === "Bash"
          ? { command: "printf ok" }
          : { file_path: "test", content: "ok" },
    },
  };
}
test("unique permission tokens, cancellation, no replay", async () => {
  const m = mock();
  m.push(request("a", "Write"));
  m.push(request("b", "Bash"));
  const [a, b] = m.events.map((o) => o.permission.token);
  m.push({ type: "control_cancel_request", request_id: "a" });
  m.turn.decide(a, true);
  m.turn.decide(b, true);
  m.turn.decide(b, true);
  assert.equal(m.replies.length, 2);
  assert.equal(m.replies[1].response.request_id, "b");
  assert.equal(m.replies[1].response.response.behavior, "allow");
  await m.finish();
});
test("read-only rejects mutating requests", async () => {
  const m = mock("read");
  m.push(request("a", "Write"));
  assert.equal(m.replies[1].response.response.behavior, "deny");
  await m.finish();
});
test("interrupt cancels pending permissions", async () => {
  const m = mock();
  m.push(request("a", "Bash"));
  m.turn.stop();
  m.turn.decide(m.events[0].permission.token, true);
  assert.equal(m.replies.at(-1).request.subtype, "interrupt");
  m.child.emit("close");
  await assert.rejects(m.turn.done, /stopped/);
});
test("Claude rules passes all trusted sources without forcing ask", () => {
  const native = args("id", true, "rules");
  assert.equal(
    native[native.indexOf("--setting-sources") + 1],
    "user,project,local",
  );
  assert(!native.includes("--settings"));
  assert(native.includes("--allow-account-switch"));
  assert(native[native.indexOf("--tools") + 1].includes("Bash"));
  assert(args("id", true, "ask").includes("--settings"));
});
test("Auto delegates to the CLI and still surfaces fallback prompts", async () => {
  const flags = args("id", true, "auto");
  assert.equal(flags[flags.indexOf("--permission-mode") + 1], "auto");
  assert(!flags.includes("--settings"));
  assert(flags.includes("--allow-account-switch"));
  const m = mock("auto");
  m.push({ type: "system", subtype: "init", permissionMode: "auto" });
  assert.equal(m.events[0].actualMode, "auto");
  m.push(request("a", "Bash"));
  assert(m.events[1].permission);
  m.turn.decide(m.events[1].permission.token, false);
  assert.equal(m.replies[1].response.response.behavior, "deny");
  await m.finish();
});

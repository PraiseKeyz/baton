const http = require("node:http");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const cp = require("node:child_process");
const assert = require("node:assert/strict");
const { buildArgs } = require("../dist/runner/args");
const { ClaudeProcess } = require("../dist/runner/claude-process");
const { prepareProfileDir } = require("../dist/profiles/layout");
const { listSessions } = require("../dist/sessions/index");

const bin = process.env.BATON_TEST_CLI;
if (!bin || !path.isAbsolute(bin)) throw new Error("Set BATON_TEST_CLI to an absolute Claude binary path");

const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "baton-cli-")));
const cwd = path.join(home, "project");
const shared = path.join(home, "claude-default");
fs.mkdirSync(cwd);
const profiles = ["work", "personal"].map((name) => {
  const dir = path.join(home, "profiles", name);
  prepareProfileDir(dir, { source: shared });
  return dir;
});

function sse(res, block, deltaPayload, stop) {
  const events = [
    ["message_start", { message: { id: "msg_1", type: "message", role: "assistant", model: "claude-test", content: [], usage: { input_tokens: 2, output_tokens: 0 } } }],
    ["content_block_start", { index: 0, content_block: block }],
    ["content_block_delta", { index: 0, delta: deltaPayload }],
    ["content_block_stop", { index: 0 }],
    ["message_delta", { delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 5 } }],
    ["message_stop", {}],
  ];
  res.writeHead(200, { "content-type": "text/event-stream" });
  for (const [type, data] of events) res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
  res.end();
}

const server = http.createServer((req, res) => {
  let raw = "";
  req.on("data", (d) => (raw += d));
  req.on("end", () => {
    if (!req.url.startsWith("/v1/messages")) return res.end("{}");
    let messages = "";
    try {
      messages = JSON.stringify(JSON.parse(raw).messages ?? []);
    } catch {}
    raw = messages;
    const run = raw.lastIndexOf("Run test");
    const say = raw.lastIndexOf("Say ");
    const result = raw.lastIndexOf('"tool_result"');
    const latest = Math.max(run, say, result);
    const toolResult = latest === result && result >= 0;
    const text = raw.slice(say);
    if (latest === run && run >= 0)
      return sse(
        res,
        { type: "tool_use", id: "toolu_1", name: "Write", input: {} },
        { type: "input_json_delta", partial_json: JSON.stringify({ file_path: path.join(cwd, "fixture.txt"), content: "write-ok" }) },
        "tool_use",
      );
    const said = say >= 0 ? (/^Say (\w+)/.exec(text)?.[1] ?? "none") : "none";
    const reply = toolResult ? "DONE" : `ECHO ${said}`;
    sse(res, { type: "text", text: "" }, { type: "text_delta", text: reply }, "end_turn");
  });
});

const children = [];

function start(configDir, options, port, events) {
  const child = cp.spawn(bin, buildArgs(options), {
    cwd,
    env: {
      HOME: home,
      PATH: "/usr/bin:/bin",
      CLAUDE_CONFIG_DIR: configDir,
      CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
      ANTHROPIC_API_KEY: "test",
      ANTHROPIC_BASE_URL: `http://127.0.0.1:${port}`,
    },
  });
  children.push(child);
  let proc;
  proc = new ClaudeProcess(child, options.mode, (e) => {
    events.push(e);
    if (e.kind === "permission")
      proc.decide(e.request.token, e.request.name === "Write" && e.request.input.file_path === path.join(cwd, "fixture.txt"));
  });
  return proc;
}

const text = (events) =>
  events
    .filter((e) => e.kind === "delta")
    .map((e) => e.text)
    .join("");

server.listen(0, "127.0.0.1", async () => {
  const port = server.address().port;
  const id = require("node:crypto").randomUUID();
  const timer = setTimeout(() => {
    console.error("Timed out");
    process.exit(1);
  }, 90_000);
  try {
    const events = [];
    const first = start(profiles[0], { sessionId: id, resume: false, mode: "ask", allowAccountSwitch: false }, port, events);
    const r1 = await first.send("Run test");
    assert.equal(r1.is_error, false, r1.result);
    assert.equal(r1.session_id, id);
    assert.equal(text(events), "DONE");
    assert(events.some((e) => e.kind === "permission"));
    assert.equal(fs.readFileSync(path.join(cwd, "fixture.txt"), "utf8"), "write-ok");
    const written = events.find((e) => e.kind === "tool" && e.tool.state === "Completed");
    assert.deepEqual(written.tool.diff, { added: 1, removed: 0, hunks: [{ start: 1, lines: ["+write-ok"] }] });
    console.log("Turn 1 wrote a file after permission");

    events.length = 0;
    const r2 = await first.send("Say second");
    assert.equal(r2.is_error, false, r2.result);
    assert.equal(r2.session_id, id);
    assert.equal(text(events), "ECHO second");
    console.log("Turn 2 reused the running process");
    first.dispose();

    const sessions = listSessions(cwd, shared);
    assert(sessions.some((s) => s.id === id), "transcript is in the shared projects folder");
    console.log("Transcript landed in the shared projects folder");

    events.length = 0;
    const second = start(profiles[1], { sessionId: id, resume: true, mode: "read", allowAccountSwitch: true }, port, events);
    const r3 = await second.send("Say third");
    assert.equal(r3.is_error, false, r3.result);
    assert.equal(r3.session_id, id);
    assert.equal(text(events), "ECHO third");
    second.dispose();
    console.log("Second profile resumed the same conversation");
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    clearTimeout(timer);
    for (const child of children) if (child.exitCode === null) child.kill("SIGTERM");
    server.close();
  }
});

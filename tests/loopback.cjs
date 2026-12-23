const http = require("node:http");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const cp = require("node:child_process");
const assert = require("node:assert/strict");
const { createInterface } = require("node:readline");
const { buildArgs } = require("../dist/runner/args");
const { loadCapabilities } = require("../dist/runner/capabilities");
const { ClaudeProcess } = require("../dist/runner/claude-process");
const { historyPage } = require("../dist/sessions/history");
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

const requests = [];
const script = [];
const decisions = {
  Write: (input) => [input.file_path === path.join(cwd, "fixture.txt")],
  AskUserQuestion: () => [true, { answers: { "Which color?": "Green" } }],
  ExitPlanMode: ({ plan }) => (plan.includes("second") ? [true] : [false, { feedback: "Please add tests" }]),
};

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
    let body = {};
    try {
      body = JSON.parse(raw);
    } catch {}
    raw = JSON.stringify(body.messages ?? []);
    if (body.tools?.length) requests.push(body);
    if (script.length && body.tools?.length) {
      const next = script.shift();
      const plan = /\/[^"\\ ]*\/plans\/[\w-]+\.md/.exec(JSON.stringify(body))?.[0];
      const input = JSON.stringify(next.input).replace("$PLAN", plan ?? "none");
      const id = `toolu_${require("node:crypto").randomUUID()}`;
      return sse(res, { type: "tool_use", id, name: next.name, input: {} }, { type: "input_json_delta", partial_json: input }, "tool_use");
    }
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

const environment = (configDir, port) => ({
  HOME: home,
  PATH: "/usr/bin:/bin",
  CLAUDE_CONFIG_DIR: configDir,
  CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
  ANTHROPIC_API_KEY: "test",
  ANTHROPIC_BASE_URL: `http://127.0.0.1:${port}`,
});

function start(configDir, options, port, events) {
  const child = cp.spawn(bin, buildArgs(options), {
    cwd,
    env: environment(configDir, port),
  });
  children.push(child);
  let proc;
  proc = new ClaudeProcess(child, options.mode, (e) => {
    events.push(e);
    if (e.kind === "permission") proc.decide(e.request.token, ...(decisions[e.request.name]?.(e.request.input) ?? [false]));
  }, path.join(configDir, "plans"));
  return proc;
}

function leaveJobRunning(configDir, sessionId, port) {
  const options = { sessionId, resume: false, mode: "ask", allowAccountSwitch: false };
  const child = cp.spawn(bin, buildArgs(options), { cwd, env: environment(configDir, port) });
  children.push(child);
  const write = (message) => child.stdin.write(`${JSON.stringify(message)}\n`);
  createInterface({ input: child.stdout }).on("line", (line) => {
    const event = JSON.parse(line);
    if (event.type === "control_request")
      write({
        type: "control_response",
        response: {
          subtype: "success",
          request_id: event.request_id,
          response: { behavior: "allow", updatedInput: event.request.input },
        },
      });
    if (event.type === "result") child.kill("SIGKILL");
  });
  write({ type: "user", session_id: "", parent_tool_use_id: null, message: { role: "user", content: "Say job" } });
  return new Promise((resolve) => child.once("close", resolve));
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

    const jobId = require("node:crypto").randomUUID();
    script.push({ name: "Bash", input: { command: "sleep 20", run_in_background: true } });
    await leaveJobRunning(profiles[0], jobId, port);
    fs.rmSync(path.join(cwd, "fixture.txt"));
    events.length = 0;
    const third = start(profiles[1], { sessionId: jobId, resume: true, mode: "ask", allowAccountSwitch: true }, port, events);
    const r4 = await third.send("Run test");
    assert.equal(r4.is_error, false, r4.result);
    assert(events.some((e) => e.kind === "permission"), "the permission request is shown");
    assert.equal(text(events), "DONE");
    third.dispose();
    console.log("A leftover background job did not cut off the reply");

    fs.mkdirSync(path.join(cwd, ".claude/commands"), { recursive: true });
    fs.writeFileSync(path.join(cwd, ".claude/commands/hello.md"), "---\ndescription: Say hello\n---\nHELLOCMD $ARGUMENTS");
    fs.writeFileSync(path.join(cwd, "plain.ts"), "PLAINCONTENT\n");
    fs.writeFileSync(path.join(cwd, "with space.ts"), "SPACECONTENT\n");
    const before = listSessions(cwd, shared).length;
    const { models, commands } = await loadCapabilities(bin, cwd, environment(profiles[0], port));
    assert(models.some((m) => m.value === "opus" && m.efforts.includes("high")));
    assert(commands.some((c) => c.name === "hello") && commands.some((c) => c.name === "compact"));
    assert.equal(listSessions(cwd, shared).length, before);
    console.log("Claude listed its models and commands without saving a conversation");

    events.length = 0;
    const planId = require("node:crypto").randomUUID();
    const options = { sessionId: planId, resume: false, mode: "plan", allowAccountSwitch: false, model: "opus", effort: "low" };
    const planner = start(profiles[0], options, port, events);
    const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
    requests.length = 0;
    await planner.send('Say files @plain.ts @"with space.ts"', [{ mediaType: "image/png", data: png }]);
    const [sent] = requests;
    assert.match(sent.model, /opus/);
    assert.equal(sent.output_config?.effort, "low");
    const body = JSON.stringify(sent.messages);
    assert(body.includes("PLAINCONTENT"), "@file content is attached");
    assert(body.includes("SPACECONTENT"), "@file with a space is attached");
    assert(body.includes('"type":"image"'), "the image is attached");
    console.log("Model, effort, mentioned files and an image reached Claude");

    requests.length = 0;
    await planner.send("/hello Bob");
    assert(JSON.stringify(requests[0].messages).includes("HELLOCMD Bob"));
    console.log("A project command ran");

    events.length = 0;
    script.push(
      { name: "AskUserQuestion", input: { questions: [{ question: "Which color?", header: "Color", multiSelect: false, options: [{ label: "Red", description: "Warm" }, { label: "Blue", description: "Cool" }] }] } },
      { name: "Write", input: { file_path: "$PLAN", content: "first plan" } },
      { name: "ExitPlanMode", input: {} },
      { name: "Write", input: { file_path: "$PLAN", content: "second plan" } },
      { name: "ExitPlanMode", input: {} },
    );
    requests.length = 0;
    const planned = await planner.send("Say plan");
    assert.equal(planned.is_error, false, planned.result);
    assert.deepEqual(
      events.filter((e) => e.kind === "permission").map((e) => e.request.name),
      ["AskUserQuestion", "ExitPlanMode", "ExitPlanMode"],
    );
    assert.deepEqual(events.find((e) => e.tool?.answers)?.tool.answers, { "Which color?": "Green" });
    assert(JSON.stringify(requests.at(-1).messages).includes("Please add tests"));
    assert.equal(planner.leftPlanMode, true);
    planner.dispose();
    const { items } = historyPage(cwd, planId, undefined, shared);
    assert.equal(items.find((i) => i.kind === "user").images, 1);
    assert(items.some((i) => i.kind === "user" && i.text === "/hello Bob"));
    console.log("Claude asked a question, revised its plan after feedback and got approval");
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    clearTimeout(timer);
    for (const child of children) if (child.exitCode === null) child.kill("SIGTERM");
    server.close();
  }
});

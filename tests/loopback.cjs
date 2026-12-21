const http = require("http"),
  fs = require("fs"),
  path = require("path"),
  cp = require("child_process");
const bin = process.env.RELAY_TEST_CLI;
if (!path.isAbsolute(bin))
  throw Error("Provide an absolute RELAY_TEST_CLI path");
const cwd = fs.mkdtempSync(path.join(require("os").tmpdir(), "relay-test-"));
const server = http.createServer((req, res) => {
  let buf = "";
  req.on("data", (d) => (buf += d));
  req.on("end", () => {
    if (!req.url.startsWith("/v1/messages")) return res.end("{}");
    const done = buf.includes('"tool_result"');

    const events = [
      [
        "message_start",
        {
          message: {
            id: "msg_123",
            type: "message",
            role: "assistant",
            model: "claude-sonnet-4-6",
            content: [],
            usage: { input_tokens: 2, output_tokens: 0 },
          },
        },
      ],
      [
        "content_block_start",
        {
          index: 0,
          content_block: done
            ? { type: "text", text: "" }
            : { type: "tool_use", id: "toolu_123", name: "Write", input: {} },
        },
      ],
      [
        "content_block_delta",
        {
          index: 0,
          delta: done
            ? { type: "text_delta", text: "DONE" }
            : {
                type: "input_json_delta",
                partial_json: JSON.stringify({
                  file_path: cwd + "/fixture.txt",
                  content: "write-ok",
                }),
              },
        },
      ],
      ["content_block_stop", { index: 0 }],
      [
        "message_delta",
        {
          delta: {
            stop_reason: done ? "end_turn" : "tool_use",
            stop_sequence: null,
          },
          usage: { output_tokens: 5 },
        },
      ],
      ["message_stop", {}],
    ];
    res.writeHead(200, { "content-type": "text/event-stream" });
    for (let [type, data] of events)
      res.write(
        "event: " +
          type +
          "\ndata: " +
          JSON.stringify({ type, ...data }) +
          "\n\n",
      );
    res.end();
  });
});
server.listen(0, "127.0.0.1", async () => {
  const x = require("../dist/stream");
  const assert = require("node:assert/strict");
  const id = require("crypto").randomUUID();
  try {
    for (const resume of [false, true]) {
      const args = x.args(id, resume, "ask");
      const c = cp.spawn(bin, args, {
        cwd,
        env: {
          HOME: cwd,
          CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
          PATH: "/usr/bin:/bin",
          CLAUDE_CONFIG_DIR: cwd + "/conf",
          ANTHROPIC_API_KEY: "test",
          ANTHROPIC_BASE_URL: "http://127.0.0.1:" + server.address().port,
        },
        timeout: 15000,
      });
      const events = [];
      const turn = x.stream(
        c,
        resume ? "Continue the fixture" : "Run test",
        "ask",
        (e) => {
          events.push(e);
          if (e.permission)
            turn.decide(
              e.permission.token,
              !resume &&
                e.permission.name === "Write" &&
                e.permission.input.file_path === cwd + "/fixture.txt",
            );
        },
      );
      const r = await turn.done;
      assert.equal(r.session_id, id);
      assert.equal(r.is_error, false);
      assert.equal(events.map((e) => e.delta).join(""), "DONE");
      if (!resume) {
        assert(events.some((e) => e.permission));
        assert.equal(fs.readFileSync(cwd + "/fixture.txt", "utf8"), "write-ok");
      }
      console.log(resume ? "Streamed resume passed" : "Streamed write passed");
    }
  } finally {
    server.close();
  }
});

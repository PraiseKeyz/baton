#!/usr/bin/env node
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createInterface } = require("node:readline");

const args = process.argv.slice(2);
const value = (flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);

if (args.includes("--version")) console.log("9.9.9 (Claude Code)");
else if (args.includes("--help")) console.log("--allow-account-switch");
else if (args[0] === "auth")
  console.log(JSON.stringify({ loggedIn: true, authMethod: "claude.ai", email: "test@example.com", orgId: "org-test" }));
else serve();

function serve() {
  const sessionId = value("--resume") ?? value("--session-id");
  const folder = path.join(os.homedir(), ".claude/projects", process.cwd().replace(/[^a-zA-Z0-9]/g, "-"));
  fs.mkdirSync(folder, { recursive: true });
  const save = (role, content, extra) =>
    fs.appendFileSync(
      path.join(folder, `${sessionId}.jsonl`),
      `${JSON.stringify({ type: role, sessionId, message: { role, content }, ...extra })}\n`,
    );
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const edit = (file) => {
    const input = { file_path: path.join(process.cwd(), file), old_string: "a", new_string: "b" };
    const use = [{ type: "tool_use", id: "edit-1", name: "Edit", input }];
    const result = [{ type: "tool_result", tool_use_id: "edit-1", content: "Updated" }];
    const details = { structuredPatch: [{ oldStart: 2, newStart: 2, lines: ["-a", "+b"] }] };
    save("assistant", use);
    save("user", result, { toolUseResult: details });
    emit({ type: "assistant", message: { content: use } });
    emit({ type: "user", message: { content: result }, tool_use_result: details });
  };
  createInterface({ input: process.stdin }).on("line", async (line) => {
    const event = JSON.parse(line);
    if (event.type !== "user") return;
    const text = event.message.content;
    save("user", text);
    if (text.startsWith("Slow")) await new Promise((done) => setTimeout(done, 4000));
    if (text.startsWith("Edit ")) edit(text.slice(5));
    const reply =`Reply to ${text.split("\n")[0]}`;
    save("assistant", reply);
    emit({ type: "stream_event", event: { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: reply } } });
    emit({ type: "result", session_id: sessionId, result: reply, duration_ms: 10 });
  });
}

import { createInterface } from "node:readline";
import { ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";

const read = ["Read", "Glob", "Grep"];
const modify = ["Edit", "Write", "Bash"];
export function args(id: string, resume: boolean, mode: string) {
  const tools = ["ask", "rules", "auto"].includes(mode)
    ? [...read, ...modify]
    : read;
  return [
    "-p",
    "--verbose",
    "--input-format",
    "stream-json",
    "--output-format",
    "stream-json",
    "--include-partial-messages",
    "--permission-prompt-tool=stdio",
    "--permission-mode",
    mode === "auto" ? "auto" : "manual",
    "--setting-sources",
    "user,project,local",
    ...(mode === "ask"
      ? ["--settings", JSON.stringify({ permissions: { ask: modify } })]
      : []),
    "--strict-mcp-config",
    "--tools",
    tools.join(","),
    ...(resume
      ? ["--resume", id, "--allow-account-switch"]
      : ["--session-id", id]),
  ];
}

type Post = (event: Record<string, unknown>) => unknown;
export function stream(
  proc: ChildProcess,
  text: string,
  mode: string,
  post: Post,
) {
  const input = proc.stdin!;
  const send = (o: object) => {
    if (!input.destroyed && !input.writableEnded && !proc.killed)
      input.write(JSON.stringify(o) + "\n");
  };
  const permissions = new Map<string, { token: string; input: object }>();
  let result: any,
    stopped = false,
    message = 0,
    error = "";
  const seen = new Set<string>();
  const controls = /[\u0000-\u0008\u000b-\u001f\u202a-\u202e\u2066-\u2069]/;
  function respond(request_id: string, allow: boolean) {
    const entry = permissions.get(request_id);
    if (!entry) return;
    permissions.delete(request_id);
    post({ dismiss: entry.token });
    send({
      type: "control_response",
      response: {
        subtype: "success",
        request_id,
        response: allow
          ? { behavior: "allow", updatedInput: entry.input }
          : {
              behavior: "deny",
              message:
                "Permission denied by Relay. Do not retry this operation.",
            },
      },
    });
  }
  function request(o: any) {
    const r = o.request,
      token = randomUUID(),
      name = r?.tool_name;
    permissions.set(o.request_id, { token, input: r?.input });
    if (
      r?.subtype !== "can_use_tool" ||
      !r.input ||
      !(
        read.includes(name) ||
        (["ask", "rules", "auto"].includes(mode) && modify.includes(name))
      ) ||
      r.input.run_in_background ||
      (name === "Bash" &&
        (typeof r.input.command !== "string" ||
          !r.input.command.trim() ||
          controls.test(r.input.command)))
    )
      return respond(o.request_id, false);
    post({
      permission: { token, name, input: r.input, toolId: r.tool_use_id },
    });
  }
  function handle(o: any) {
    if (stopped || result) return;
    switch (o.type) {
      case "control_request":
        return request(o);
      case "control_cancel_request": {
        const p = permissions.get(o.request_id);
        if (p) {
          permissions.delete(o.request_id);
          post({ dismiss: p.token });
        }
        return;
      }
      case "system":
        if (o.subtype === "init")
          post({ model: o.model, actualMode: o.permissionMode || "unknown" });
        if (o.subtype === "status" && o.permissionMode)
          post({ actualMode: o.permissionMode });
        return;
      case "stream_event": {
        const e = o.event;
        if (e.type === "message_start") {
          message++;
          seen.clear();
        }
        const block = message + ":" + e.index;
        if (e.type === "content_block_start") {
          const c = e.content_block;
          if (c.type === "tool_use")
            post({ tool: { id: c.id, name: c.name, state: "Preparing" } });
          if (c.type === "thinking") post({ activity: "Thinking…" });
          if (c.type === "text" && c.text) {
            seen.add(block);
            post({ block, delta: c.text });
          }
        }
        if (e.type === "content_block_delta" && e.delta.type === "text_delta") {
          seen.add(block);
          post({ block, delta: e.delta.text });
        }
        return;
      }
      case "assistant":
        for (const [index, c] of (o.message?.content || []).entries()) {
          if (c.type === "tool_use")
            post({
              tool: {
                id: c.id,
                name: c.name,
                input: c.input,
                state: "Requested",
              },
            });
          if (c.type === "text" && !seen.size)
            post({ block: o.uuid || message + ":" + index, delta: c.text });
        }
        return;
      case "tool_progress":
        post({
          tool: {
            id: o.tool_use_id,
            name: o.tool_name,
            state: "Running · " + Math.round(o.elapsed_time_seconds) + "s",
          },
        });
        return;
      case "user":
        if (Array.isArray(o.message?.content))
          for (const c of o.message.content)
            if (c.type === "tool_result") {
              const body =
                typeof c.content === "string"
                  ? c.content
                  : JSON.stringify(c.content ?? "");
              post({
                tool: {
                  id: c.tool_use_id,
                  state: c.is_error ? "Failed" : "Completed",
                  output:
                    body.slice(0, 20000) +
                    (body.length > 20000 ? "\n… output truncated" : ""),
                },
              });
            }
        return;
      case "result":
        result = o;
        input.end();
        return;
    }
  }
  const lines = createInterface({ input: proc.stdout! });
  lines.on("line", (l) => {
    if (!l.trim()) return;
    try {
      handle(JSON.parse(l));
    } catch {
      error = "Invalid CLI event";
      proc.kill();
    }
  });
  proc
    .stderr!.setEncoding("utf8")
    .on("data", (d) => (error = (error + d).slice(-1200)));
  input.on("error", () => {});
  const done = new Promise<any>((resolve, reject) => {
    proc.once("error", reject);
    proc.once("close", () => {
      permissions.clear();
      if (stopped) return reject(Error("Response stopped."));
      if (!result)
        return reject(
          Error(error || "Claude closed before finishing. Check your sign-in."),
        );
      resolve(result);
    });
  });
  send({
    type: "user",
    session_id: "",
    parent_tool_use_id: null,
    message: { role: "user", content: text },
  });
  return {
    done,
    decide(token: string, allow: boolean) {
      if (stopped || result) return;
      for (const [id, p] of permissions)
        if (p.token === token) {
          respond(id, allow);
          break;
        }
    },
    stop() {
      if (stopped || result) return;
      stopped = true;
      permissions.clear();
      send({
        type: "control_request",
        request_id: randomUUID(),
        request: { subtype: "interrupt" },
      });
      input.end();
      const timer = setTimeout(() => {
        if (proc.exitCode === null) proc.kill("SIGTERM");
      }, 1200);
      proc.once("close", () => clearTimeout(timer));
    },
  };
}

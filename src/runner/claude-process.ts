import { randomUUID } from "node:crypto";
import { createInterface } from "node:readline";
import type { Readable, Writable } from "node:stream";
import { LIMITS } from "../config";
import { parseJson } from "../util/json";
import { canModify, MODIFY_TOOLS, type PermissionMode, READ_TOOLS } from "./args";
import type { CliEvent, ContentBlock, ResultEvent, ToolInput } from "./cli-events";
import type { TurnEvent } from "./turn-events";

export interface ChildLike {
  stdin: Writable | null;
  stdout: Readable | null;
  stderr: Readable | null;
  exitCode: number | null;
  kill(signal?: NodeJS.Signals): boolean;
  once(event: "close", listener: () => void): unknown;
  once(event: "error", listener: (error: Error) => void): unknown;
}

interface PendingTurn {
  resolve(result: ResultEvent): void;
  reject(error: Error): void;
}

const CONTROL_CHARS = /[\u0000-\u0008\u000b-\u001f\u202a-\u202e\u2066-\u2069]/;
const DENY_MESSAGE = "Permission denied by Relay. Do not retry this operation.";

export class ClaudeProcess {
  private turn: PendingTurn | undefined;
  private readonly permissions = new Map<string, { token: string; input: ToolInput }>();
  private readonly seen = new Set<string>();
  private readonly exitListeners: (() => void)[] = [];
  private message = 0;
  private stopping = false;
  private closed = false;
  private failure = "";

  constructor(
    private readonly child: ChildLike,
    private readonly mode: PermissionMode,
    private readonly sink: (event: TurnEvent) => void,
  ) {
    const stdout = child.stdout;
    if (!stdout || !child.stdin) throw new Error("Claude process has no pipes.");
    createInterface({ input: stdout }).on("line", (line) => this.line(line));
    child.stderr?.setEncoding("utf8");
    child.stderr?.on("data", (chunk: string) => {
      this.failure = (this.failure + chunk).slice(-LIMITS.stderrTail);
    });
    child.stdin.on("error", () => undefined);
    child.once("error", (error) => {
      this.failure = error.message;
    });
    child.once("close", () => this.close());
  }

  get alive(): boolean {
    return !this.closed && !this.stopping;
  }

  get busy(): boolean {
    return this.turn !== undefined;
  }

  onExit(listener: () => void): void {
    this.exitListeners.push(listener);
  }

  send(text: string): Promise<ResultEvent> {
    if (!this.alive) return Promise.reject(new Error("Claude is not running."));
    if (this.turn) return Promise.reject(new Error("Claude is still answering."));
    return new Promise<ResultEvent>((resolve, reject) => {
      this.turn = { resolve, reject };
      this.write({
        type: "user",
        session_id: "",
        parent_tool_use_id: null,
        message: { role: "user", content: text },
      });
    });
  }

  decide(token: string, allow: boolean): void {
    if (!this.turn || this.stopping) return;
    for (const [id, entry] of this.permissions)
      if (entry.token === token) {
        this.respond(id, allow);
        return;
      }
  }

  stop(): void {
    if (this.closed || this.stopping) return;
    this.stopping = true;
    for (const { token } of this.permissions.values()) this.sink({ kind: "dismiss", token });
    this.permissions.clear();
    if (this.turn)
      this.write({ type: "control_request", request_id: randomUUID(), request: { subtype: "interrupt" } });
    this.shutdown();
  }

  dispose(): void {
    if (this.closed) return;
    this.stopping = true;
    this.shutdown();
  }

  private shutdown(): void {
    this.child.stdin?.end();
    const timer = setTimeout(() => {
      if (this.child.exitCode === null) this.child.kill("SIGTERM");
    }, LIMITS.stopGraceMs);
    this.child.once("close", () => clearTimeout(timer));
  }

  private close(): void {
    this.closed = true;
    this.permissions.clear();
    const turn = this.turn;
    this.turn = undefined;
    if (turn)
      turn.reject(
        new Error(
          this.stopping ? "Response stopped." : this.failure.trim() || "Claude closed before finishing. Check the sign-in.",
        ),
      );
    for (const listener of this.exitListeners) listener();
  }

  private write(payload: object): void {
    const stdin = this.child.stdin;
    if (stdin && !stdin.destroyed && !stdin.writableEnded) stdin.write(`${JSON.stringify(payload)}\n`);
  }

  private line(raw: string): void {
    if (!raw.trim()) return;
    const event = parseJson<CliEvent>(raw);
    if (!event) {
      this.failure = "Claude sent an unreadable event.";
      this.child.kill("SIGTERM");
      return;
    }
    if (!this.turn || this.stopping) return;
    this.handle(event);
  }

  private respond(requestId: string, allow: boolean): void {
    const entry = this.permissions.get(requestId);
    if (!entry) return;
    this.permissions.delete(requestId);
    this.sink({ kind: "dismiss", token: entry.token });
    this.write({
      type: "control_response",
      response: {
        subtype: "success",
        request_id: requestId,
        response: allow
          ? { behavior: "allow", updatedInput: entry.input }
          : { behavior: "deny", message: DENY_MESSAGE },
      },
    });
  }

  private permitted(name: string | undefined, input: ToolInput): boolean {
    if (!name) return false;
    const allowed = READ_TOOLS.includes(name) || (canModify(this.mode) && MODIFY_TOOLS.includes(name));
    if (!allowed || input.run_in_background) return false;
    if (name !== "Bash") return true;
    return typeof input.command === "string" && Boolean(input.command.trim()) && !CONTROL_CHARS.test(input.command);
  }

  private request(event: CliEvent): void {
    const requestId = event.request_id;
    if (!requestId) return;
    const request = event.request;
    const input = request?.input ?? {};
    const token = randomUUID();
    this.permissions.set(requestId, { token, input });
    if (request?.subtype !== "can_use_tool" || !request.input || !this.permitted(request.tool_name, input)) {
      this.respond(requestId, false);
      return;
    }
    this.sink({
      kind: "permission",
      request: { token, name: request.tool_name ?? "", input, toolId: request.tool_use_id },
    });
  }

  private toolResult(block: ContentBlock): void {
    if (!block.tool_use_id) return;
    const body = typeof block.content === "string" ? block.content : JSON.stringify(block.content ?? "");
    this.sink({
      kind: "tool",
      tool: {
        id: block.tool_use_id,
        state: block.is_error ? "Failed" : "Completed",
        output:
          body.length > LIMITS.toolOutput ? `${body.slice(0, LIMITS.toolOutput)}\n… output truncated` : body,
      },
    });
  }

  private handle(event: CliEvent): void {
    switch (event.type) {
      case "control_request":
        this.request(event);
        return;
      case "control_cancel_request": {
        const entry = event.request_id ? this.permissions.get(event.request_id) : undefined;
        if (entry && event.request_id) {
          this.permissions.delete(event.request_id);
          this.sink({ kind: "dismiss", token: entry.token });
        }
        return;
      }
      case "system":
        if (event.subtype === "init")
          this.sink({ kind: "model", model: event.model ?? "", mode: event.permissionMode ?? "unknown" });
        if (event.subtype === "status" && event.permissionMode)
          this.sink({ kind: "mode", mode: event.permissionMode });
        return;
      case "stream_event": {
        const stream = event.event;
        if (!stream) return;
        if (stream.type === "message_start") {
          this.message++;
          this.seen.clear();
        }
        const block = `${this.message}:${stream.index ?? 0}`;
        if (stream.type === "content_block_start" && stream.content_block) {
          const c = stream.content_block;
          if (c.type === "tool_use" && c.id) this.sink({ kind: "tool", tool: { id: c.id, name: c.name, state: "Preparing" } });
          if (c.type === "thinking") this.sink({ kind: "activity", text: "Thinking…" });
          if (c.type === "text" && c.text) {
            this.seen.add(block);
            this.sink({ kind: "delta", block, text: c.text });
          }
        }
        if (stream.type === "content_block_delta" && stream.delta?.type === "text_delta" && stream.delta.text) {
          this.seen.add(block);
          this.sink({ kind: "delta", block, text: stream.delta.text });
        }
        return;
      }
      case "assistant": {
        const content = Array.isArray(event.message?.content) ? event.message.content : [];
        content.forEach((c, index) => {
          if (c.type === "tool_use" && c.id)
            this.sink({ kind: "tool", tool: { id: c.id, name: c.name, input: c.input, state: "Requested" } });
          if (c.type === "text" && c.text && !this.seen.size)
            this.sink({ kind: "delta", block: event.uuid ?? `${this.message}:${index}`, text: c.text });
        });
        return;
      }
      case "tool_progress":
        if (event.tool_use_id)
          this.sink({
            kind: "tool",
            tool: {
              id: event.tool_use_id,
              name: event.tool_name,
              state: `Running · ${Math.round(event.elapsed_time_seconds ?? 0)}s`,
            },
          });
        return;
      case "user":
        if (Array.isArray(event.message?.content))
          for (const c of event.message.content) if (c.type === "tool_result") this.toolResult(c);
        return;
      case "result": {
        const turn = this.turn;
        this.turn = undefined;
        this.permissions.clear();
        this.seen.clear();
        turn?.resolve(event as ResultEvent);
        return;
      }
    }
  }
}

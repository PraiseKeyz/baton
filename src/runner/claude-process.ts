import { randomUUID } from "node:crypto";
import { createInterface } from "node:readline";
import type { Readable, Writable } from "node:stream";
import { LIMITS } from "../config";
import { parseJson } from "../util/json";
import type { ImageAttachment } from "../panel/image";
import { type PermissionMode, toolsFor } from "./args";
import type { CliEvent, ContentBlock, ResultEvent, ToolInput } from "./cli-events";
import { PLAN_TOOL, QUESTION_TOOL } from "./modes";
import { isPlanFile } from "./plan-file";
import { clip, resultAnswers, resultDiff, resultText } from "./tool-result";
import type { DecisionReply, TurnEvent } from "./turn-events";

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
  id: string;
  started: boolean;
  resolve(result: ResultEvent): void;
  reject(error: Error): void;
}

const CONTROL_CHARS = /[\u0000-\u0008\u000b-\u001f\u202a-\u202e\u2066-\u2069]/;
const DENY_MESSAGE = "Permission denied by Baton. Do not retry this operation.";
const DENY_MESSAGES: Record<string, string> = {
  [QUESTION_TOOL]: "The user skipped these questions. Continue with your best judgment and say what you assumed.",
  [PLAN_TOOL]: "The user wants to keep planning. Do not start the work. Ask what they would like to change.",
};

export class ClaudeProcess {
  private turn: PendingTurn | undefined;
  private readonly permissions = new Map<string, { token: string; name: string; input: ToolInput }>();
  private readonly seen = new Set<string>();
  private readonly exitListeners: (() => void)[] = [];
  private message = 0;
  private stopping = false;
  private closed = false;
  private planApproved = false;
  private failure = "";

  constructor(
    private readonly child: ChildLike,
    private readonly mode: PermissionMode,
    private readonly sink: (event: TurnEvent) => void,
    private readonly plansDir?: string,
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

  get leftPlanMode(): boolean {
    return this.mode === "plan" && this.planApproved;
  }

  get busy(): boolean {
    return this.turn !== undefined;
  }

  onExit(listener: () => void): void {
    this.exitListeners.push(listener);
  }

  send(text: string, images: ImageAttachment[] = []): Promise<ResultEvent> {
    if (!this.alive) return Promise.reject(new Error("Claude is not running."));
    if (this.turn) return Promise.reject(new Error("Claude is still answering."));
    return new Promise<ResultEvent>((resolve, reject) => {
      const id = randomUUID();
      this.turn = { id, started: false, resolve, reject };
      this.write({
        type: "user",
        uuid: id,
        session_id: "",
        parent_tool_use_id: null,
        message: { role: "user", content: images.length ? this.withImages(text, images) : text },
      });
    });
  }

  private withImages(text: string, images: ImageAttachment[]): object[] {
    return [
      ...images.map((i) => ({ type: "image", source: { type: "base64", media_type: i.mediaType, data: i.data } })),
      ...(text.trim() ? [{ type: "text", text }] : []),
    ];
  }

  decide(token: string, allow: boolean, reply: DecisionReply = {}): void {
    if (!this.turn || this.stopping) return;
    for (const [id, entry] of this.permissions)
      if (entry.token === token) {
        this.respond(id, allow, reply);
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
    if (this.stopping) return;
    if (this.turn) this.handle(event, this.turn);
    else if (event.type === "control_request") this.refuse(event);
  }

  private refuse(event: CliEvent): void {
    if (!event.request_id) return;
    this.permissions.set(event.request_id, { token: randomUUID(), name: event.request?.tool_name ?? "", input: {} });
    this.respond(event.request_id, false);
  }

  private respond(requestId: string, allow: boolean, reply: DecisionReply = {}): void {
    const entry = this.permissions.get(requestId);
    if (!entry) return;
    this.permissions.delete(requestId);
    if (allow && entry.name === PLAN_TOOL) this.planApproved = true;
    this.sink({ kind: "dismiss", token: entry.token });
    this.write({
      type: "control_response",
      response: {
        subtype: "success",
        request_id: requestId,
        response: allow
          ? {
              behavior: "allow",
              updatedInput: entry.name === QUESTION_TOOL ? { ...entry.input, answers: reply.answers ?? {} } : entry.input,
            }
          : { behavior: "deny", message: reply.feedback?.trim() || (DENY_MESSAGES[entry.name] ?? DENY_MESSAGE) },
      },
    });
  }

  private permitted(name: string | undefined, input: ToolInput): boolean {
    if (!name || !toolsFor(this.mode).includes(name) || input.run_in_background) return false;
    if (name !== "Bash") return true;
    return typeof input.command === "string" && Boolean(input.command.trim()) && !CONTROL_CHARS.test(input.command);
  }

  private request(event: CliEvent): void {
    const requestId = event.request_id;
    if (!requestId) return;
    const request = event.request;
    const input = request?.input ?? {};
    const token = randomUUID();
    this.permissions.set(requestId, { token, name: request?.tool_name ?? "", input });
    if (request?.subtype !== "can_use_tool" || !request.input || !this.permitted(request.tool_name, input)) {
      this.respond(requestId, false);
      return;
    }
    if (isPlanFile(request.tool_name, input, this.plansDir)) {
      this.respond(requestId, true);
      return;
    }
    this.sink({
      kind: "permission",
      request: { token, name: request.tool_name ?? "", input, toolId: request.tool_use_id },
    });
  }

  private toolResult(block: ContentBlock, details: unknown): void {
    if (!block.tool_use_id) return;
    this.sink({
      kind: "tool",
      tool: {
        id: block.tool_use_id,
        state: block.is_error ? "Failed" : "Completed",
        output: clip(resultText(block.content), LIMITS.toolOutput),
        diff: resultDiff(details),
        answers: resultAnswers(details),
      },
    });
  }

  private handle(event: CliEvent, turn: PendingTurn): void {
    switch (event.type) {
      case "command_lifecycle":
        if (event.command_uuid === turn.id && event.state === "started") turn.started = true;
        return;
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
        if (event.subtype === "compact_boundary") this.sink({ kind: "compacted" });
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
          if (c.type === "thinking") this.sink({ kind: "thinking" });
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
          for (const c of event.message.content) if (c.type === "tool_result") this.toolResult(c, event.tool_use_result);
        return;
      case "result": {
        if (event.origin?.kind === "task-notification" && !turn.started) return;
        this.turn = undefined;
        this.permissions.clear();
        this.seen.clear();
        turn.resolve(event as ResultEvent);
        return;
      }
    }
  }
}

import * as fs from "node:fs";
import { join } from "node:path";
import { LIMITS } from "../config";
import { clip, resultAnswers, resultDiff, resultText, trimInput } from "../runner/tool-result";
import type { ToolUpdate } from "../runner/turn-events";
import { parseJson } from "../util/json";
import { findSession, projectFolder, type SessionOwner } from "./index";
import { commandOutput, imageCount, promptText, type TranscriptBlock, type TranscriptLine } from "./transcript";

export type HistoryItem =
  | { kind: "user"; text: string; time?: number; images?: number }
  | { kind: "text"; text: string }
  | { kind: "thinking"; text: string }
  | { kind: "tool"; tool: ToolUpdate }
  | { kind: "note"; text: string }
  | { kind: "owner"; owner: SessionOwner };

export interface HistoryPage {
  items: HistoryItem[];
  cursor: number;
}

const RELEVANT = /"type"\s*:\s*"(user|assistant|session-owner)"/;
const INTERNAL_LINE = '{"type":"api-request';

function preview(text: string): string {
  return text.length > LIMITS.historyMessage ? `${text.slice(0, LIMITS.historyMessage)}\n… preview truncated` : text;
}

function sameOwner(a: SessionOwner, b: SessionOwner): boolean {
  return a.accountUuid === b.accountUuid && a.organizationUuid === b.organizationUuid;
}

class PageBuilder {
  readonly items: HistoryItem[] = [];
  private readonly results = new Map<string, Partial<ToolUpdate>>();
  private owner: SessionOwner | undefined;
  private ownerFrom = 0;

  get full(): boolean {
    return this.items.length >= LIMITS.historyPage && !this.results.size;
  }

  add(line: TranscriptLine): void {
    if (line.type === "session-owner") this.addOwner(line);
    else if (line.type === "assistant") this.addAssistant(line);
    else if (line.type === "user") this.addUser(line);
  }

  private addOwner(line: TranscriptLine): void {
    if (!line.accountUuid || !line.organizationUuid) return;
    const owner = { accountUuid: line.accountUuid, organizationUuid: line.organizationUuid };
    if (this.owner && !sameOwner(this.owner, owner))
      this.items.splice(this.ownerFrom, 0, { kind: "owner", owner: this.owner });
    this.owner = owner;
    this.ownerFrom = this.items.length;
  }

  private addAssistant(line: TranscriptLine): void {
    const content = line.message?.content;
    const blocks: TranscriptBlock[] = typeof content === "string" ? [{ type: "text", text: content }] : (content ?? []);
    for (const block of [...blocks].reverse()) {
      if (block.type === "text" && block.text?.trim()) this.items.push({ kind: "text", text: preview(block.text) });
      if (block.type === "thinking") this.items.push({ kind: "thinking", text: preview(block.thinking ?? "") });
      if (block.type === "tool_use" && block.id) {
        const result = this.results.get(block.id);
        this.results.delete(block.id);
        this.items.push({
          kind: "tool",
          tool: {
            id: block.id,
            name: block.name,
            input: trimInput(block.input ?? {}, LIMITS.historyTool),
            state: "Ended",
            ...result,
          },
        });
      }
    }
  }

  private addUser(line: TranscriptLine): void {
    const content = line.message?.content;
    if (Array.isArray(content))
      for (const block of content)
        if (block.type === "tool_result" && block.tool_use_id)
          this.results.set(block.tool_use_id, {
            state: block.is_error ? "Failed" : "Completed",
            output: clip(resultText(block.content), LIMITS.historyTool),
            diff: resultDiff(line.toolUseResult),
            answers: resultAnswers(line.toolUseResult),
          });
    if (line.isMeta) return;
    if (line.isCompactSummary) {
      this.items.push({ kind: "note", text: "Claude summarized the conversation up to here" });
      return;
    }
    const output = commandOutput(line);
    if (output !== undefined) {
      if (output) this.items.push({ kind: "text", text: preview(output) });
      return;
    }
    const text = promptText(line);
    const images = imageCount(line);
    if (!text && !images) return;
    if (text.startsWith("[Request interrupted")) this.items.push({ kind: "note", text: "Stopped" });
    else {
      const time = Date.parse(line.timestamp ?? "") || undefined;
      this.items.push({ kind: "user", text: preview(text), time, ...(images ? { images } : {}) });
    }
  }
}

export function historyPage(cwd: string, id: string, before?: number, configDir?: string): HistoryPage {
  if (!id || !findSession(cwd, id, configDir)) throw new Error("Select a saved conversation first.");
  const fd = fs.openSync(join(projectFolder(cwd, configDir), `${id}.jsonl`), "r");
  try {
    const size = fs.fstatSync(fd).size;
    const end = before ?? size;
    if (!Number.isSafeInteger(end) || end < 0 || end > size)
      throw new Error("The conversation changed. Open it again.");
    const buf = Buffer.alloc(Math.min(end, LIMITS.historyBytes));
    const start = end - buf.length;
    fs.readSync(fd, buf, 0, buf.length, start);
    const page = new PageBuilder();
    let cursor = start;
    let right = buf.length;
    while (right > 0) {
      const left = buf.lastIndexOf(10, right - 1) + 1;
      if (left === 0 && start > 0) {
        cursor = right === buf.length ? start : start + right + 1;
        break;
      }
      const raw = buf.toString("utf8", left, right);
      right = left - 1;
      cursor = start + left;
      if (raw.startsWith(INTERNAL_LINE) || !RELEVANT.test(raw)) continue;
      const line = parseJson<TranscriptLine>(raw);
      if (!line || line.sessionId !== id || line.isSidechain) continue;
      page.add(line);
      if (page.full) break;
    }
    return { items: page.items.reverse(), cursor };
  } finally {
    fs.closeSync(fd);
  }
}

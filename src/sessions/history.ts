import * as fs from "node:fs";
import { join } from "node:path";
import { LIMITS } from "../config";
import { parseJson } from "../util/json";
import { findSession, projectFolder } from "./index";
import { messageText, type TranscriptLine } from "./transcript";

export interface HistoryTurn {
  role: "user" | "assistant";
  text: string;
}

export interface HistoryPage {
  turns: HistoryTurn[];
  cursor: number;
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
    const turns: HistoryTurn[] = [];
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
      if (!raw.includes('"message"')) continue;
      const line = parseJson<TranscriptLine>(raw);
      if (!line || line.sessionId !== id || line.isSidechain || line.isMeta) continue;
      if (line.type !== "user" && line.type !== "assistant") continue;
      const text = messageText(line);
      if (!text) continue;
      turns.push({
        role: line.type,
        text:
          text.length > LIMITS.historyMessage
            ? `${text.slice(0, LIMITS.historyMessage)}\n… preview truncated`
            : text,
      });
      if (turns.length >= LIMITS.historyPage) break;
    }
    return { turns: turns.reverse(), cursor };
  } finally {
    fs.closeSync(fd);
  }
}

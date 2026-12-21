import { LIMITS } from "../config";
import type { ToolInput } from "./cli-events";

export interface DiffHunk {
  start: number;
  lines: string[];
}

export interface FileDiff {
  added: number;
  removed: number;
  hunks: DiffHunk[];
  cut?: boolean;
}

export function clip(text: string, limit: number): string {
  return text.length > limit ? `${text.slice(0, limit)}\n… output truncated` : text;
}

export function resultText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return content === undefined || content === null ? "" : JSON.stringify(content);
  return content
    .map((block: { type?: unknown; text?: unknown }) =>
      typeof block?.text === "string" ? block.text : block?.type === "image" ? "[image]" : "",
    )
    .filter(Boolean)
    .join("\n");
}

export function resultDiff(details: unknown): FileDiff | undefined {
  if (!details || typeof details !== "object") return undefined;
  const { structuredPatch, type, content } = details as { structuredPatch?: unknown; type?: unknown; content?: unknown };
  if (!Array.isArray(structuredPatch)) return undefined;
  const source: DiffHunk[] = structuredPatch.map((hunk: { newStart?: unknown; lines?: unknown }) => ({
    start: typeof hunk?.newStart === "number" ? hunk.newStart : 1,
    lines: Array.isArray(hunk?.lines) ? hunk.lines.filter((l): l is string => typeof l === "string") : [],
  }));
  if (!source.length && type === "create" && typeof content === "string" && content)
    source.push({ start: 1, lines: content.replace(/\n$/, "").split("\n").map((l) => `+${l}`) });
  const diff: FileDiff = { added: 0, removed: 0, hunks: [] };
  let room = LIMITS.diffLines;
  for (const hunk of source) {
    for (const line of hunk.lines) {
      if (line.startsWith("+")) diff.added++;
      if (line.startsWith("-")) diff.removed++;
    }
    const lines = hunk.lines.slice(0, room).map((l) => l.slice(0, LIMITS.diffLine));
    if (lines.length < hunk.lines.length) diff.cut = true;
    room -= lines.length;
    if (lines.length) diff.hunks.push({ start: hunk.start, lines });
  }
  return diff;
}

export function resultAnswers(details: unknown): Record<string, string> | undefined {
  const answers = details && typeof details === "object" ? (details as { answers?: unknown }).answers : undefined;
  if (!answers || typeof answers !== "object") return undefined;
  return Object.fromEntries(Object.entries(answers).filter((e): e is [string, string] => typeof e[1] === "string"));
}

export function trimInput(input: ToolInput, limit: number): ToolInput {
  return Object.fromEntries(
    Object.entries(input).map(([key, value]) => [key, typeof value === "string" ? clip(value, limit) : value]),
  );
}

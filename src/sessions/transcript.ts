import type { ToolInput } from "../runner/cli-events";

export interface TranscriptBlock {
  type?: string;
  text?: string;
  thinking?: string;
  id?: string;
  name?: string;
  input?: ToolInput;
  tool_use_id?: string;
  is_error?: boolean;
  content?: unknown;
}

export interface TranscriptLine {
  type?: string;
  sessionId?: string;
  timestamp?: string;
  isSidechain?: boolean;
  isMeta?: boolean;
  isCompactSummary?: boolean;
  customTitle?: string;
  aiTitle?: string;
  lastPrompt?: string;
  accountUuid?: string;
  organizationUuid?: string;
  toolUseResult?: unknown;
  message?: { content?: string | TranscriptBlock[] };
}

const HIDDEN_BLOCK =
  /<(system-reminder|ide_opened_file|ide_selection|task-notification|local-command-caveat|artifact-[\w-]+)\b[^>]*>[\s\S]*?<\/\1>/g;

export function messageText(line: TranscriptLine): string {
  const content = line.message?.content;
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .filter((b) => b.type === "text" && typeof b.text === "string")
    .map((b) => b.text)
    .join("\n");
}

const COMMAND_NAME = /<command-name>([\s\S]*?)<\/command-name>/;
const COMMAND_ARGS = /<command-args>([\s\S]*?)<\/command-args>/;
const COMMAND_OUTPUT = /^<local-command-std(?:out|err)>([\s\S]*?)<\/local-command-std(?:out|err)>$/;
const IMAGE_SOURCE = /^\[Image: (?:source: .*|original \d.*)\]$/gm;

export function promptText(line: TranscriptLine): string {
  const text = messageText(line);
  const command = COMMAND_NAME.exec(text)?.[1].trim();
  if (command) return `${command} ${COMMAND_ARGS.exec(text)?.[1] ?? ""}`.trim();
  return text.replace(HIDDEN_BLOCK, "").replace(IMAGE_SOURCE, "").trim();
}

export function commandOutput(line: TranscriptLine): string | undefined {
  return COMMAND_OUTPUT.exec(messageText(line).trim())?.[1].trim();
}

export function imageCount(line: TranscriptLine): number {
  const content = line.message?.content;
  return Array.isArray(content) ? content.filter((b) => b.type === "image").length : 0;
}

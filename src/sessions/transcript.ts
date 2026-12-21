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

export function promptText(line: TranscriptLine): string {
  return messageText(line).replace(HIDDEN_BLOCK, "").trim();
}

export interface TranscriptBlock {
  type?: string;
  text?: string;
}

export interface TranscriptLine {
  type?: string;
  sessionId?: string;
  isSidechain?: boolean;
  isMeta?: boolean;
  customTitle?: string;
  aiTitle?: string;
  lastPrompt?: string;
  accountUuid?: string;
  organizationUuid?: string;
  message?: { content?: string | TranscriptBlock[] };
}

export function messageText(line: TranscriptLine): string {
  const content = line.message?.content;
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .filter((b) => b.type === "text" && typeof b.text === "string")
    .map((b) => b.text)
    .join("\n");
}

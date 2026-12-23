export interface ToolInput {
  command?: unknown;
  file_path?: unknown;
  run_in_background?: unknown;
  [key: string]: unknown;
}

export interface ContentBlock {
  type: string;
  id?: string;
  name?: string;
  text?: string;
  input?: ToolInput;
  tool_use_id?: string;
  is_error?: boolean;
  content?: unknown;
}

export interface StreamEvent {
  type: string;
  index?: number;
  content_block?: ContentBlock;
  delta?: { type: string; text?: string };
}

export interface ResultEvent {
  type: "result";
  subtype?: string;
  is_error?: boolean;
  result?: string;
  session_id?: string;
  duration_ms?: number;
}

export interface CliEvent {
  type: string;
  state?: string;
  command_uuid?: string;
  origin?: { kind?: string };
  subtype?: string;
  uuid?: string;
  model?: string;
  permissionMode?: string;
  request_id?: string;
  request?: { subtype?: string; tool_name?: string; input?: ToolInput; tool_use_id?: string };
  event?: StreamEvent;
  message?: { content?: ContentBlock[] | string };
  tool_use_result?: unknown;
  tool_use_id?: string;
  tool_name?: string;
  elapsed_time_seconds?: number;
}

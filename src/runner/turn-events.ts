import type { ToolInput } from "./cli-events";
import type { FileDiff } from "./tool-result";

export interface ToolUpdate {
  id: string;
  name?: string;
  input?: ToolInput;
  state: string;
  output?: string;
  diff?: FileDiff;
}

export interface PermissionRequest {
  token: string;
  name: string;
  input: ToolInput;
  toolId?: string;
}

export type TurnEvent =
  | { kind: "model"; model: string; mode: string }
  | { kind: "mode"; mode: string }
  | { kind: "thinking" }
  | { kind: "delta"; block: string; text: string }
  | { kind: "tool"; tool: ToolUpdate }
  | { kind: "permission"; request: PermissionRequest }
  | { kind: "dismiss"; token: string };

import { ACCOUNT_SWITCH_FLAG } from "../config";
import { canModify, type PermissionMode } from "./modes";

export { canModify, isPermissionMode, PERMISSION_MODES, type PermissionMode } from "./modes";

export const READ_TOOLS = ["Read", "Glob", "Grep"];
export const MODIFY_TOOLS = ["Edit", "Write", "Bash"];

export interface LaunchOptions {
  sessionId: string;
  resume: boolean;
  mode: PermissionMode;
  allowAccountSwitch: boolean;
}

export function buildArgs(o: LaunchOptions): string[] {
  const tools = canModify(o.mode) ? [...READ_TOOLS, ...MODIFY_TOOLS] : READ_TOOLS;
  return [
    "-p",
    "--verbose",
    "--input-format",
    "stream-json",
    "--output-format",
    "stream-json",
    "--include-partial-messages",
    "--permission-prompt-tool=stdio",
    "--permission-mode",
    o.mode === "auto" ? "auto" : "manual",
    "--setting-sources",
    "user,project,local",
    ...(o.mode === "ask" ? ["--settings", JSON.stringify({ permissions: { ask: MODIFY_TOOLS } })] : []),
    "--strict-mcp-config",
    "--tools",
    tools.join(","),
    ...(o.resume
      ? ["--resume", o.sessionId, ...(o.allowAccountSwitch ? [ACCOUNT_SWITCH_FLAG] : [])]
      : ["--session-id", o.sessionId]),
  ];
}

import { ACCOUNT_SWITCH_FLAG } from "../config";
import { canModify, ENTER_PLAN_TOOL, type PermissionMode, PLAN_TOOL, QUESTION_TOOL } from "./modes";

export { canModify, isPermissionMode, PERMISSION_MODES, type PermissionMode } from "./modes";

export const READ_TOOLS = ["Read", "Glob", "Grep"];
export const MODIFY_TOOLS = ["Edit", "Write", "Bash"];
const PLAN_TOOLS = [ENTER_PLAN_TOOL, PLAN_TOOL];

const CLI_MODES: Record<PermissionMode, string> = { ask: "manual", auto: "auto", plan: "plan", rules: "manual", read: "manual" };

export interface LaunchOptions {
  sessionId: string;
  resume: boolean;
  mode: PermissionMode;
  allowAccountSwitch: boolean;
  model?: string;
  effort?: string;
}

export function toolsFor(mode: PermissionMode): string[] {
  return [...READ_TOOLS, ...(canModify(mode) ? [...MODIFY_TOOLS, ...PLAN_TOOLS] : []), QUESTION_TOOL];
}

export function buildArgs(o: LaunchOptions): string[] {
  const asks = o.mode === "ask" || o.mode === "plan";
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
    CLI_MODES[o.mode],
    "--setting-sources",
    "user,project,local",
    ...(asks ? ["--settings", JSON.stringify({ permissions: { ask: MODIFY_TOOLS } })] : []),
    "--strict-mcp-config",
    "--tools",
    toolsFor(o.mode).join(","),
    ...(o.model ? ["--model", o.model] : []),
    ...(o.effort ? ["--effort", o.effort] : []),
    ...(o.resume
      ? ["--resume", o.sessionId, ...(o.allowAccountSwitch ? [ACCOUNT_SWITCH_FLAG] : [])]
      : ["--session-id", o.sessionId]),
  ];
}

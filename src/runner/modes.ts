export const PERMISSION_MODES = ["ask", "auto", "plan", "rules", "read"] as const;
export type PermissionMode = (typeof PERMISSION_MODES)[number];

export const QUESTION_TOOL = "AskUserQuestion";
export const PLAN_TOOL = "ExitPlanMode";
export const ENTER_PLAN_TOOL = "EnterPlanMode";

export function isPermissionMode(value: unknown): value is PermissionMode {
  return typeof value === "string" && (PERMISSION_MODES as readonly string[]).includes(value);
}

export function canModify(mode: PermissionMode): boolean {
  return mode !== "read";
}

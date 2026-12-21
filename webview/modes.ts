import { PERMISSION_MODES, type PermissionMode } from "../src/runner/modes";

export function isPermissionModeValue(value: string): value is PermissionMode {
  return (PERMISSION_MODES as readonly string[]).includes(value);
}

export const MODE_NOTES: Record<PermissionMode, string> = {
  ask: "",
  read: "",
  plan: "Plan · Claude explores and proposes a plan before changing anything.",
  auto: "Auto · Claude reviews actions. Commands and edits may run without asking.",
  rules: "Claude rules · Allowed commands and edits may run without asking.",
};

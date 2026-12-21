import { dirname, isAbsolute, normalize } from "node:path";
import type { ToolInput } from "./cli-events";

export function isPlanFile(name: string | undefined, input: ToolInput, plansDir: string | undefined): boolean {
  const path = input.file_path;
  return (
    Boolean(plansDir) &&
    (name === "Write" || name === "Edit") &&
    typeof path === "string" &&
    isAbsolute(path) &&
    normalize(path) === path &&
    path.endsWith(".md") &&
    dirname(path) === plansDir
  );
}

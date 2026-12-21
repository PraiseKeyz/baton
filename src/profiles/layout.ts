import * as fs from "node:fs";
import { join, resolve, sep } from "node:path";
import { ALWAYS_SHARED_DIRS, DEFAULT_CONFIG_DIR, PROFILES_DIR, SHARED_ENTRIES } from "../config";

export interface LayoutReport {
  linked: string[];
  conflicts: string[];
}

function lstat(path: string): fs.Stats | undefined {
  try {
    return fs.lstatSync(path);
  } catch {
    return undefined;
  }
}

export function prepareProfileDir(
  dir: string,
  source: string = DEFAULT_CONFIG_DIR,
): LayoutReport {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  for (const name of ALWAYS_SHARED_DIRS)
    fs.mkdirSync(join(source, name), { recursive: true, mode: 0o700 });
  const report: LayoutReport = { linked: [], conflicts: [] };
  for (const name of SHARED_ENTRIES) {
    const from = join(source, name);
    const to = join(dir, name);
    if (!lstat(from)) continue;
    const existing = lstat(to);
    if (!existing) {
      fs.symlinkSync(from, to);
      report.linked.push(name);
    } else if (!existing.isSymbolicLink()) report.conflicts.push(name);
  }
  return report;
}

export function isManagedProfileDir(dir: string, root: string = PROFILES_DIR): boolean {
  const full = resolve(dir);
  return full.startsWith(resolve(root) + sep) && full !== resolve(root);
}

export function removeProfileDir(dir: string, root: string = PROFILES_DIR): void {
  if (!isManagedProfileDir(dir, root)) throw new Error("Refusing to delete a folder Relay does not manage.");
  fs.rmSync(dir, { recursive: true, force: true });
}

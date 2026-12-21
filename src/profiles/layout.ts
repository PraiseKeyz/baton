import * as fs from "node:fs";
import { join, resolve, sep } from "node:path";
import { ALWAYS_SHARED_DIRS, DEFAULT_CONFIG_DIR, PLATFORM, PROFILES_DIR, SHARED_ENTRIES } from "../config";
import type { Platform } from "../platform";

export interface LayoutReport {
  linked: string[];
  conflicts: string[];
  unshared: string[];
}

export interface LayoutOptions {
  source?: string;
  platform?: Platform;
}

function lstat(path: string): fs.Stats | undefined {
  try {
    return fs.lstatSync(path);
  } catch {
    return undefined;
  }
}

function link(from: string, to: string, isDirectory: boolean, platform: Platform): boolean {
  try {
    if (isDirectory) fs.symlinkSync(from, to, platform === "win32" ? "junction" : "dir");
    else fs.symlinkSync(from, to, "file");
    return true;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "EPERM" || code === "EACCES") return false;
    throw error;
  }
}

export function prepareProfileDir(dir: string, options: LayoutOptions = {}): LayoutReport {
  const source = options.source ?? DEFAULT_CONFIG_DIR;
  const platform = options.platform ?? PLATFORM;
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  for (const name of ALWAYS_SHARED_DIRS) fs.mkdirSync(join(source, name), { recursive: true, mode: 0o700 });
  const report: LayoutReport = { linked: [], conflicts: [], unshared: [] };
  for (const name of SHARED_ENTRIES) {
    const from = join(source, name);
    const to = join(dir, name);
    const target = lstat(from);
    if (!target) continue;
    const existing = lstat(to);
    if (existing?.isSymbolicLink()) continue;
    if (existing) {
      report.conflicts.push(name);
      continue;
    }
    if (link(from, to, fs.statSync(from).isDirectory(), platform)) report.linked.push(name);
    else report.unshared.push(name);
  }
  return report;
}

export function isManagedProfileDir(dir: string, root: string = PROFILES_DIR): boolean {
  const full = resolve(dir);
  const base = resolve(root);
  const inside = PLATFORM === "win32" ? full.toLowerCase().startsWith(`${base.toLowerCase()}${sep}`) : full.startsWith(`${base}${sep}`);
  return inside && full !== base;
}

export function removeProfileDir(dir: string, root: string = PROFILES_DIR): void {
  if (!isManagedProfileDir(dir, root)) throw new Error("Refusing to delete a folder Relay does not manage.");
  fs.rmSync(dir, { recursive: true, force: true });
}

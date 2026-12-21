import * as fs from "node:fs";
import { join } from "node:path";
import { DEFAULT_CONFIG_DIR, LIMITS, PLATFORM, SESSION_FILE } from "../config";
import { parseJson } from "../util/json";

const HEAD_BYTES = 16_384;

export function encodeProjectPath(cwd: string): string {
  return cwd.replace(/[^a-zA-Z0-9]/g, "-");
}

function sameText(a: string, b: string): boolean {
  return PLATFORM === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b;
}

function recordedCwd(folder: string): string | undefined {
  let names: string[];
  try {
    names = fs.readdirSync(folder).filter((n) => SESSION_FILE.test(n));
  } catch {
    return undefined;
  }
  for (const name of names) {
    let fd: number | undefined;
    try {
      fd = fs.openSync(join(folder, name), "r");
      const buffer = Buffer.alloc(HEAD_BYTES);
      const read = fs.readSync(fd, buffer, 0, HEAD_BYTES, 0);
      for (const raw of buffer.toString("utf8", 0, read).split("\n")) {
        const cwd = parseJson<{ cwd?: unknown }>(raw)?.cwd;
        if (typeof cwd === "string") return cwd;
      }
    } catch {
    } finally {
      if (fd !== undefined) fs.closeSync(fd);
    }
  }
  return undefined;
}

export function projectFolder(cwd: string, configDir: string = DEFAULT_CONFIG_DIR): string {
  const root = join(configDir, "projects");
  const encoded = encodeProjectPath(cwd);
  const exact = join(root, encoded);
  if (encoded.length <= LIMITS.projectFolderName || fs.existsSync(exact)) return exact;
  const prefix = encoded.slice(0, LIMITS.projectFolderName);
  let names: string[];
  try {
    names = fs.readdirSync(root);
  } catch {
    return exact;
  }
  const matches = names.filter((n) => sameText(n.slice(0, prefix.length), prefix));
  if (matches.length === 1) return join(root, matches[0]);
  const owned = matches.find((n) => {
    const recorded = recordedCwd(join(root, n));
    return recorded !== undefined && sameText(recorded, cwd);
  });
  return owned ? join(root, owned) : exact;
}

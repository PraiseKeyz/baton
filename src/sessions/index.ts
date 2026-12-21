import * as fs from "node:fs";
import { join } from "node:path";
import { DEFAULT_CONFIG_DIR, LIMITS, SESSION_FILE } from "../config";
import { parseJson } from "../util/json";
import { messageText, type TranscriptLine } from "./transcript";

export interface SessionOwner {
  accountUuid: string;
  organizationUuid: string;
}

export interface SessionSummary {
  id: string;
  title: string;
  time: number;
  size: number;
  owner?: SessionOwner;
}

interface ScanResult {
  stamp: string;
  title: string;
  owner?: SessionOwner;
}

const SCAN_HINT = /"(customTitle|aiTitle|lastPrompt|session-owner|type"\s*:\s*"user)"/;
const cache = new Map<string, ScanResult>();

export function projectFolder(cwd: string, configDir: string = DEFAULT_CONFIG_DIR): string {
  return join(configDir, "projects", cwd.replace(/[^a-zA-Z0-9]/g, "-"));
}

function scan(file: string, stat: fs.Stats): ScanResult {
  const stamp = `${stat.size}-${stat.mtimeMs}`;
  const hit = cache.get(file);
  if (hit?.stamp === stamp) return hit;
  const names: { custom?: string; generated?: string; first?: string; prompt?: string } = {};
  let owner: SessionOwner | undefined;
  const fd = fs.openSync(file, "r");
  try {
    const read = (start: number, length: number) => {
      const data = Buffer.alloc(length);
      fs.readSync(fd, data, 0, length, start);
      for (const raw of data.toString("utf8").split("\n")) {
        if (!SCAN_HINT.test(raw)) continue;
        const line = parseJson<TranscriptLine>(raw);
        if (!line) continue;
        if (line.type === "custom-title" && line.customTitle) names.custom = line.customTitle;
        if (line.type === "ai-title" && line.aiTitle) names.generated = line.aiTitle;
        if (line.type === "last-prompt" && line.lastPrompt) names.prompt = line.lastPrompt;
        if (line.type === "session-owner" && line.accountUuid && line.organizationUuid)
          owner = { accountUuid: line.accountUuid, organizationUuid: line.organizationUuid };
        if (line.type === "user" && !line.isMeta && !line.isSidechain && !names.first) {
          const text = messageText(line);
          if (text && !text.startsWith("<")) names.first = text;
        }
      }
    };
    const size = Math.min(stat.size, LIMITS.titleScanBytes);
    if (stat.size > size) read(0, size);
    read(stat.size - size, size);
  } finally {
    fs.closeSync(fd);
  }
  const raw = names.custom || names.generated || names.first || names.prompt || "Untitled conversation";
  const title = raw.replace(/\s+/g, " ").trim().slice(0, LIMITS.title);
  const result: ScanResult = { stamp, title, owner };
  cache.set(file, result);
  return result;
}

export function listSessions(cwd: string, configDir?: string): SessionSummary[] {
  const folder = projectFolder(cwd, configDir);
  let names: string[];
  try {
    names = fs.readdirSync(folder);
  } catch {
    return [];
  }
  const sessions: SessionSummary[] = [];
  for (const name of names) {
    if (!SESSION_FILE.test(name)) continue;
    const file = join(folder, name);
    let stat: fs.Stats;
    try {
      stat = fs.statSync(file);
    } catch {
      continue;
    }
    const { title, owner } = scan(file, stat);
    sessions.push({ id: name.slice(0, -6), title, owner, time: stat.mtimeMs, size: stat.size });
  }
  return sessions.sort((a, b) => b.time - a.time);
}

export function findSession(cwd: string, id: string, configDir?: string): SessionSummary | undefined {
  return listSessions(cwd, configDir).find((s) => s.id === id);
}

import * as fs from "node:fs";
import { delimiter, join } from "node:path";
import {
  ACCOUNT_SWITCH_FLAG,
  BUNDLED_BINARY,
  CLI_NAME,
  EXTENSION_FOLDER,
  EXTENSION_ROOTS,
  PLATFORM,
  SETTING_CLI_PATH,
  SETTINGS_SECTION,
  STATIC_CLI_CANDIDATES,
} from "../config";
import { findEnvKey } from "../platform";
import { baseEnv } from "./env";
import { exec } from "./exec";
import { compareVersions, parseVersion } from "./version";

export interface ClaudeCli {
  path: string;
  version: string;
}

let cached: Promise<ClaudeCli> | undefined;

export function findCli(configured?: string): Promise<ClaudeCli> {
  if (!cached)
    cached = discover(configured).catch((error: unknown) => {
      cached = undefined;
      throw error;
    });
  return cached;
}

export function resetCli(): void {
  cached = undefined;
}

function executable(path: string): boolean {
  try {
    fs.accessSync(path, fs.constants.X_OK);
    return fs.statSync(path).isFile();
  } catch {
    return false;
  }
}

interface Candidate {
  path: string;
  version?: string;
  pinned: boolean;
}

function bundledBinaries(): Candidate[] {
  const found: Candidate[] = [];
  for (const root of EXTENSION_ROOTS) {
    let names: string[];
    try {
      names = fs.readdirSync(root);
    } catch {
      continue;
    }
    for (const name of names) {
      const version = EXTENSION_FOLDER.exec(name)?.[1];
      if (version) found.push({ path: join(root, name, ...BUNDLED_BINARY), version, pinned: false });
    }
  }
  return found;
}

function pathBinaries(): Candidate[] {
  return [
    ...(process.env[findEnvKey(process.env, "PATH", PLATFORM)] ?? "")
      .split(delimiter)
      .filter(Boolean)
      .map((dir) => join(dir, CLI_NAME)),
    ...STATIC_CLI_CANDIDATES,
  ].map((path) => ({ path, pinned: false }));
}

export function candidates(configured?: string): Candidate[] {
  const seen = new Set<string>();
  const result: Candidate[] = [];
  for (const candidate of [
    ...(configured ? [{ path: configured, pinned: true }] : []),
    ...bundledBinaries(),
    ...pathBinaries(),
  ]) {
    if (!executable(candidate.path)) continue;
    let real = candidate.path;
    try {
      real = fs.realpathSync(candidate.path);
    } catch {}
    if (seen.has(real)) continue;
    seen.add(real);
    result.push(candidate);
  }
  return result;
}

async function versionOf(candidate: Candidate): Promise<string | undefined> {
  if (candidate.version) return candidate.version;
  try {
    return parseVersion((await exec(candidate.path, ["--version"], baseEnv())).stdout);
  } catch {
    return undefined;
  }
}

async function supportsAccountSwitch(path: string): Promise<boolean> {
  try {
    return (await exec(path, ["--help"], baseEnv())).stdout.includes(ACCOUNT_SWITCH_FLAG);
  } catch {
    return false;
  }
}

async function discover(configured?: string): Promise<ClaudeCli> {
  const found = candidates(configured);
  const versions = await Promise.all(found.map(versionOf));
  const ranked = found
    .map((c, i) => ({ path: c.path, pinned: c.pinned, version: versions[i] }))
    .filter((c): c is { path: string; version: string; pinned: boolean } => Boolean(c.version))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || compareVersions(b.version, a.version));
  for (const candidate of ranked)
    if (await supportsAccountSwitch(candidate.path))
      return { path: candidate.path, version: candidate.version };
  throw new Error(
    configured
      ? `The Claude CLI at ${configured} does not support ${ACCOUNT_SWITCH_FLAG}. Update Claude Code or clear the ${SETTINGS_SECTION}.${SETTING_CLI_PATH} setting.`
      : "No compatible Claude CLI found. Install or update Claude Code.",
  );
}

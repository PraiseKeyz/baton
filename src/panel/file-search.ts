import { execFile } from "node:child_process";
import * as v from "vscode";
import { LIMITS } from "../config";
import { projectPath } from "./reference";
import { type FileMatch, rankFiles } from "./rank-files";

const FALLBACK_EXCLUDE = "**/{node_modules,.git,dist,build,out,.next,target,venv,.venv}/**";

function gitFiles(cwd: string): Promise<string[] | undefined> {
  return new Promise((resolve) => {
    execFile(
      "git",
      ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "--deduplicate"],
      { cwd, maxBuffer: LIMITS.fileListBytes, timeout: LIMITS.cliTimeoutMs },
      (error, stdout) => resolve(error ? undefined : stdout.split("\0").filter(Boolean)),
    );
  });
}

async function listFiles(cwd: string): Promise<string[]> {
  const tracked = await gitFiles(cwd);
  if (tracked) return tracked;
  const found = await v.workspace.findFiles(new v.RelativePattern(cwd, "**/*"), FALLBACK_EXCLUDE, LIMITS.fileList);
  return found.map((uri) => projectPath(cwd, uri.fsPath));
}

export class FileSearch {
  private files: Promise<string[]> | undefined;
  private listedAt = 0;

  constructor(private readonly cwd: string) {}

  async search(query: string): Promise<FileMatch[]> {
    if (!this.files || Date.now() - this.listedAt > LIMITS.fileListAgeMs) {
      this.listedAt = Date.now();
      this.files = listFiles(this.cwd);
    }
    return rankFiles(await this.files, query, LIMITS.fileMatches);
  }
}

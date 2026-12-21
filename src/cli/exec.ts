import { execFile } from "node:child_process";
import { HOME, LIMITS } from "../config";

export interface ExecResult {
  stdout: string;
  stderr: string;
  code: number;
}

export function exec(
  file: string,
  args: string[],
  env: NodeJS.ProcessEnv,
  cwd: string = HOME,
): Promise<ExecResult> {
  return new Promise((resolve, reject) => {
    execFile(
      file,
      args,
      { env, cwd, timeout: LIMITS.cliTimeoutMs, maxBuffer: 4 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error && typeof error.code !== "number") return reject(error);
        resolve({ stdout, stderr, code: typeof error?.code === "number" ? error.code : 0 });
      },
    );
  });
}

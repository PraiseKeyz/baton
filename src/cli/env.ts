import { delimiter } from "node:path";
import { EXTRA_PATH_DIRS, STRIPPED_ENV } from "../config";

export function baseEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env))
    if (!STRIPPED_ENV.test(key)) env[key] = value;
  const path = (env.PATH ?? "").split(delimiter).filter(Boolean);
  env.PATH = [...EXTRA_PATH_DIRS.filter((d) => !path.includes(d)), ...path].join(delimiter);
  return env;
}

export function profileEnv(configDir: string | undefined): NodeJS.ProcessEnv {
  const env = baseEnv();
  if (configDir) env.CLAUDE_CONFIG_DIR = configDir;
  return env;
}

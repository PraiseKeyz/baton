import { delimiter } from "node:path";
import { EXTRA_PATH_DIRS, PLATFORM, STRIPPED_ENV } from "../config";
import { findEnvKey } from "../platform";

export function baseEnv(source: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(source)) if (!STRIPPED_ENV.test(key)) env[key] = value;
  const pathKey = findEnvKey(env, "PATH", PLATFORM);
  const path = (env[pathKey] ?? "").split(delimiter).filter(Boolean);
  env[pathKey] = [...EXTRA_PATH_DIRS.filter((d) => !path.includes(d)), ...path].join(delimiter);
  return env;
}

export function profileEnv(configDir: string | undefined): NodeJS.ProcessEnv {
  const env = baseEnv();
  if (configDir) env.CLAUDE_CONFIG_DIR = configDir;
  return env;
}

import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { LIMITS } from "../config";
import { parseJson } from "../util/json";

export interface ModelChoice {
  value: string;
  name: string;
  description: string;
  efforts: string[];
}

export interface SlashCommand {
  name: string;
  description: string;
  hint: string;
}

export interface Capabilities {
  models: ModelChoice[];
  commands: SlashCommand[];
}

const BUILT_IN = new Set(["compact", "clear", "context", "usage", "init", "security-review", "recap"]);
const ARGS = [
  "-p",
  "--verbose",
  "--input-format",
  "stream-json",
  "--output-format",
  "stream-json",
  "--no-session-persistence",
  "--setting-sources",
  "user,project,local",
  "--settings",
  JSON.stringify({ disableAllHooks: true }),
  "--strict-mcp-config",
];

type Fields = Record<string, unknown>;

const text = (value: unknown): string => (typeof value === "string" ? value : "");
const records = (value: unknown): Fields[] =>
  Array.isArray(value) ? value.filter((v): v is Fields => Boolean(v) && typeof v === "object") : [];

export function readCapabilities(response: unknown): Capabilities {
  const { models, commands } = (response && typeof response === "object" ? response : {}) as Fields;
  return {
    models: records(models)
      .filter((m) => text(m.value))
      .map((m) => ({
        value: text(m.value),
        name: text(m.displayName) || text(m.value),
        description: text(m.description),
        efforts: Array.isArray(m.supportedEffortLevels)
          ? m.supportedEffortLevels.filter((e): e is string => typeof e === "string")
          : [],
      })),
    commands: records(commands)
      .filter((c) => text(c.name) && !text(c.name).startsWith("_") && (!c.builtin || BUILT_IN.has(text(c.name))))
      .map((c) => ({
        name: text(c.name),
        description: (text(c.menuDescription) || text(c.description)).slice(0, LIMITS.commandDescription),
        hint: text(c.argumentHint),
      })),
  };
}

export function loadCapabilities(cli: string, cwd: string, env: NodeJS.ProcessEnv): Promise<Capabilities> {
  return new Promise((resolve, reject) => {
    const child = spawn(cli, ARGS, { cwd, env, stdio: ["pipe", "pipe", "ignore"] });
    const timer = setTimeout(() => child.kill("SIGTERM"), LIMITS.cliTimeoutMs);
    createInterface({ input: child.stdout }).on("line", (line) => {
      const event = parseJson<{ type?: string; response?: { subtype?: string; response?: unknown } }>(line);
      if (event?.type !== "control_response") return;
      if (event.response?.subtype === "success") resolve(readCapabilities(event.response.response));
      child.stdin.end();
    });
    child.stdin.on("error", () => undefined);
    child.once("error", reject);
    child.once("close", () => {
      clearTimeout(timer);
      reject(new Error("Claude did not list its models and commands."));
    });
    child.stdin.write(
      `${JSON.stringify({ type: "control_request", request_id: "capabilities", request: { subtype: "initialize" } })}\n`,
    );
  });
}

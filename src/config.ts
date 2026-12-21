import { homedir } from "node:os";
import { join } from "node:path";
import { currentPlatform, platformPaths } from "./platform";

export const PLATFORM = currentPlatform();
export const HOME = homedir();
export const DEFAULT_CONFIG_DIR = join(HOME, ".claude");
export const DEFAULT_GLOBAL_STATE = join(HOME, ".claude.json");
export const PROFILE_GLOBAL_STATE = ".claude.json";
export const RELAY_HOME = join(HOME, ".relay-accounts");
export const PROFILES_DIR = join(RELAY_HOME, "profiles");
export const DEFAULT_PROFILE_ID = "default";
export const DEFAULT_PROFILE_LABEL = "Default";

export const SHARED_ENTRIES = [
  "projects",
  "file-history",
  "todos",
  "settings.json",
  "CLAUDE.md",
  "skills",
  "agents",
  "commands",
  "plugins",
  "output-styles",
] as const;
export const ALWAYS_SHARED_DIRS = ["projects", "file-history"] as const;

const paths = platformPaths(PLATFORM, HOME, process.env);

export const EXTENSION_ROOTS = [
  ".vscode/extensions",
  ".vscode-insiders/extensions",
  ".vscode-oss/extensions",
  ".cursor/extensions",
  ".windsurf/extensions",
].map((p) => join(HOME, p));
export const EXTENSION_FOLDER = /^anthropic\.claude-code-(\d+\.\d+\.\d+)/;
export const CLI_NAME = paths.cliName;
export const BUNDLED_BINARY = ["resources", "native-binary", CLI_NAME];
export const EXTRA_PATH_DIRS = paths.extraPathDirs;
export const STATIC_CLI_CANDIDATES = paths.staticCandidates;
export const ACCOUNT_SWITCH_FLAG = "--allow-account-switch";
export const STRIPPED_ENV = /^(ANTHROPIC_|CLAUDE_|CLAUDECODE)/i;

export const LIMITS = {
  toolOutput: 20_000,
  historyMessage: 32_000,
  historyPage: 24,
  historyBytes: 4 * 1024 * 1024,
  titleScanBytes: 131_072,
  title: 180,
  stderrTail: 1_200,
  stopGraceMs: 1_500,
  cliTimeoutMs: 20_000,
  projectFolderName: 200,
};

export const STATE_KEYS = {
  profiles: "relayAccounts.profiles.v1",
  lastProfile: "relayAccounts.lastProfile",
  consentPrefix: "relayAccounts.consent.",
};

export const SETTINGS_SECTION = "relayAccounts";
export const SETTING_CLI_PATH = "cliPath";

export const COMMANDS = {
  open: "relayAccounts.open",
  terminal: "relayAccounts.openTerminal",
  addAccount: "relayAccounts.addAccount",
  manageAccounts: "relayAccounts.manageAccounts",
};

export const WEBVIEW_TYPE = "relayAccounts.chat";

export const USAGE_LIMIT_PATTERN =
  /usage limit|rate limit|limit reached|limit will reset|hit your limit|out of (extra )?usage|credit balance is too low/i;

export const SESSION_FILE = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}\.jsonl$/i;

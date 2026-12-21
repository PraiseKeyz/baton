import { homedir } from "node:os";
import { join } from "node:path";
import { currentPlatform, platformPaths } from "./platform";

export const PLATFORM = currentPlatform();
export const HOME = homedir();
export const DEFAULT_CONFIG_DIR = join(HOME, ".claude");
export const DEFAULT_GLOBAL_STATE = join(HOME, ".claude.json");
export const PROFILE_GLOBAL_STATE = ".claude.json";
export const PRODUCT = "Baton";
export const APP_HOME = join(HOME, ".baton-accounts");
export const PROFILES_DIR = join(APP_HOME, "profiles");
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
  historyPage: 80,
  historyTool: 6_000,
  diffLines: 400,
  diffLine: 600,
  historyBytes: 4 * 1024 * 1024,
  titleScanBytes: 131_072,
  title: 180,
  stderrTail: 1_200,
  stopGraceMs: 1_500,
  cliTimeoutMs: 20_000,
  projectFolderName: 200,
  tabTitle: 40,
  snippet: 20_000,
  lockWaitMs: 2_000,
  viewWaitMs: 3_000,
  commandDescription: 240,
  imageFileBytes: 20 * 1024 * 1024,
  reply: 8_000,
  fileList: 20_000,
  fileListBytes: 64 * 1024 * 1024,
  fileListAgeMs: 10_000,
  fileMatches: 30,
};

export const STATE_KEYS = {
  profiles: "baton.profiles.v1",
  lastProfile: "baton.lastProfile",
  lastModel: "baton.lastModel",
  consentPrefix: "baton.consent.",
};

export const SETTINGS_SECTION = "baton";
export const SETTING_CLI_PATH = "cliPath";
export const SETTING_LOCATION = "location";
export const SETTING_LOCK_GROUP = "lockEditorGroup";
export const LOCATION_SIDEBAR = "sidebar";

export const VIEWS = {
  primary: "baton.sidebar",
  secondary: "baton.sidebarSecondary",
};
export const CONTEXT_NO_SECONDARY = "baton.noSecondarySidebar";
export const SECONDARY_SIDEBAR_VERSION = "1.106.0";

export const COMMANDS = {
  newChat: "baton.newChat",
  dock: "baton.openInSidebar",
  toggleFocus: "baton.toggleFocus",
  addSelection: "baton.addSelection",
  addFile: "baton.addFile",
  open: "baton.open",
  terminal: "baton.openTerminal",
  addAccount: "baton.addAccount",
  manageAccounts: "baton.manageAccounts",
};

export const WEBVIEW_TYPE = "baton.chat";

export const USAGE_LIMIT_PATTERN =
  /usage limit|rate limit|limit reached|limit will reset|hit your limit|out of (extra )?usage|credit balance is too low/i;

export const SESSION_FILE = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}\.jsonl$/i;
